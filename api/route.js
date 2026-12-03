// =========================
// 주소 정리
// =========================
function cleanAddress(addr = "") {
  return String(addr)
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ⚡ 2026-11-23 티맵 요청마다 5초 제한 · 전체 22초 안에 끝낸다(예전엔 제한이 없어 길을 못 찾으면 20번 넘게 연달아 물어 504로 끝났다)
const tfetch = (url, opts = {}, ms = 5000) => {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(t));
};

// 🧭 2026-12-02 구간별 거리 · 시간(사용자 요청) — 티맵 경로의 선(LineString) distance(m) · time(초)을 경유지 점(B1 · B2 …)에서 끊어 더한다
//  · 출발 → 경유1 → 경유2 → 도착 이면 legs 3개 [{ km, min }] · 경유지 수와 안 맞으면 null(화면은 구간 줄을 안 보여 준다)
export function legsOf(features, viaCount, viaCoords = []) {
  if (!Array.isArray(features) || !viaCount) return null;
  const ok = (legs) => (legs && legs.length === viaCount + 1 && legs.every((l) => l.km > 0 || l.min > 0) ? legs : null);
  const fmt = (d, t) => ({ km: Math.round(d / 100) / 10, min: Math.round(t / 60) });
  // ① 티맵이 경유지 점에 pointType(B1 · B2 …)을 붙여 줄 때
  {
    const legs = []; let d = 0, t = 0;
    for (const f of features) {
      const g = f?.geometry?.type, p = f?.properties || {};
      if (g === "LineString") { d += Number(p.distance) || 0; t += Number(p.time) || 0; }
      else if (g === "Point" && /^(B|PP)\d+$/.test(String(p.pointType || ""))) { legs.push(fmt(d, t)); d = 0; t = 0; }
    }
    legs.push(fmt(d, t));
    if (ok(legs)) return legs;
  }
  // ② 안 붙여 주면 — 경유지 좌표에 가장 가까이 지나가는 선 끝에서 나눈다(순서대로)
  const lines = features.filter((f) => f?.geometry?.type === "LineString" && (f.geometry.coordinates || []).length);
  if (viaCoords.length !== viaCount || lines.length < viaCount + 1) return null;
  const dist2 = ([lng, lat], v) => { const dx = (lng - v.lon) * Math.cos((v.lat * Math.PI) / 180); const dy = lat - v.lat; return dx * dx + dy * dy; };
  const cuts = []; let from = 0;
  for (let k = 0; k < viaCount; k++) {
    let best = -1, bd = Infinity;
    for (let j = from; j < lines.length - (viaCount - k); j++) { const c = lines[j].geometry.coordinates; const dd = dist2(c[c.length - 1], viaCoords[k]); if (dd < bd) { bd = dd; best = j; } }
    if (best < 0 || bd > 0.0004) return null; // 약 2km 넘게 떨어지면 못 믿는다
    cuts.push(best); from = best + 1;
  }
  const legs = []; let d = 0, t = 0, k = 0;
  lines.forEach((f, j) => { d += Number(f.properties?.distance) || 0; t += Number(f.properties?.time) || 0; if (k < cuts.length && j === cuts[k]) { legs.push(fmt(d, t)); d = 0; t = 0; k++; } });
  legs.push(fmt(d, t));
  return ok(legs);
}

export default async function handler(req, res) {
  const deadline = Date.now() + 22000;
  let tmapBusy = false; // 티맵이 한도 초과 · 서버 오류를 돌려주면 더 묻지 않는다

  // ✅ CORS 헤더
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const { fromAddr, toAddr, viaPoints = [] } = req.body;

    if (!fromAddr || !toAddr) {
      return res.status(400).json({ error: "주소 누락" });
    }

    const TMAP_KEY = "rmzwkLwH9N4i9ayxDj9GR6l8hyFDaEk52ZQs4yer";

    // =========================
    // 0️⃣ 도로명 → 지번 변환
    // =========================
    const convertToJibun = async (addr) => {
      try {
        const r = await tfetch(
          "https://apis.openapi.sk.com/tmap/geo/convertAddress?version=1&format=json",
          {
            method: "POST",
            headers: {
              appKey: TMAP_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              address: addr,
              coordType: "WGS84GEO",
            }),
          }
        );

        if (!r.ok) return addr;

        const data = await r.json();
        const jibun =
          data?.addressInfo?.fullAddress ||
          data?.addressInfo?.buildingName;

        return jibun || addr;
      } catch {
        return addr;
      }
    };

    // =========================
    // 1️⃣ 주소 → 좌표
    // 🔥 TMAP: newLat/newLon 필드가 실제 좌표값
    //    lat = 위도(Y) 33~38, lon = 경도(X) 126~130
    // =========================
    const geocode = async (addr) => {
      const url =
        "https://apis.openapi.sk.com/tmap/geo/fullAddrGeo" +
        "?version=1&format=json&fullAddr=" +
        encodeURIComponent(addr);

      const r = await tfetch(url, {
        method: "GET",
        headers: { appKey: TMAP_KEY },
      });

      if (!r.ok) return null;

      const j = await r.json();
      const coord = j?.coordinateInfo?.coordinate?.[0];

      if (!coord) return null;

      // 🔥 핵심 수정: newLat/newLon 우선 사용
      const rawLat = parseFloat(coord.newLat || coord.lat);
      const rawLon = parseFloat(coord.newLon || coord.lon);

      if (!rawLat || !rawLon) return null;

      // 🔥 한국 좌표 범위 검증 (lat: 33~38, lon: 126~130)
      if (rawLat < 33 || rawLat > 38 || rawLon < 126 || rawLon > 130) {
        console.warn("⚠️ 좌표 범위 이상 — lat:", rawLat, "lon:", rawLon, "addr:", addr);
        return null;
      }

      return {
        lat: rawLat,  // 위도 Y
        lon: rawLon,  // 경도 X
      };
    };

    // =========================
    // 1-1️⃣ 강화된 fallback
    // =========================
    const tryGeocode = async (addr) => {
      // 🔥 1차 시도가 성공하면 여기서 바로 끝 — 예전엔 성공 여부와 상관없이
      // 매번 지번 변환 + 재조회까지 추가로 호출해서 왕복 네트워크 요청이
      // 항상 최소 3번씩 발생했다.
      const result = await geocode(addr);
      if (result) return result;

      const jibun = await convertToJibun(addr);
      if (jibun) {
        const jibunResult = await geocode(jibun);
        if (jibunResult) return jibunResult;
      }

      const parts = addr.split(" ");
      for (let i = parts.length - 1; i >= 2; i--) {
        const short = parts.slice(0, i).join(" ");
        const shortResult = await geocode(short);
        if (shortResult) return shortResult;
      }

      return null;
    };

    // 🔥 출발지/도착지를 순차로 기다리지 않고 동시에 조회 (왕복 시간 절반으로)
    const [from, to] = await Promise.all([
      tryGeocode(cleanAddress(fromAddr)),
      tryGeocode(cleanAddress(toAddr)),
    ]);

    // 🔥 좌표 디버그 로그
    console.log("📍 from:", from, "| 원본주소:", fromAddr);
    console.log("📍 to  :", to,   "| 원본주소:", toAddr);

    if (!from || !to) {
      return res.status(200).json({
        distanceKm: "0.0",
        durationMin: 0,
        path: [],
        error: "GEOCODE_FAIL",
      });
    }

    // =========================
    // 2️⃣ 경로 시도 함수
    // 🔥 TMAP Routes: startX = 경도(lon), startY = 위도(lat)
    // =========================
    const tryRoute = async (startX, startY, endX, endY, passList = []) => {
      try {
        const body = {
          startX,
          startY,
          endX,
          endY,
          reqCoordType: "WGS84GEO",
          resCoordType: "WGS84GEO",
          searchOption: "0",
          tollgateFareOption: "16",
          // ⭐ 실시간 교통정보(구간별 원활/서행/지체/정체) — 지도에 티맵처럼 색으로 표시
          trafficInfo: "Y",
        };
        // 경유지 있으면 추가 (TMAP passList: "경도,위도_경도,위도" 형식)
        if (passList.length > 0) {
          body.passList = passList.map(p => `${p.lon},${p.lat}`).join("_");
        }
        const routeRes = await tfetch(
          "https://apis.openapi.sk.com/tmap/routes?version=1&format=json",
          {
            method: "POST",
            headers: {
              appKey: TMAP_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
          }
        );

        if (!routeRes.ok) { if (routeRes.status === 429 || routeRes.status >= 500) tmapBusy = true; return null; }

        const json = await routeRes.json();
        const features = json?.features;

        return features && features.length ? features : null;
      } catch {
        return null;
      }
    };

    // =========================
    // 3️⃣ 경로 재시도 (도로 스냅 효과)
    // 🔥 lon = X, lat = Y 순서 엄격히 지킴
    // =========================
    const getRoute = async (start, end, viaCoords = []) => {
      const offsets = [
        [0, 0],
        [0.0005, 0],
        [-0.0005, 0],
        [0, 0.0005],
        [0, -0.0005],
        [0.001, 0],
        [0, 0.001],
      ];

      // 출발지 이동
      for (const [dx, dy] of offsets) {
        if (tmapBusy || Date.now() > deadline) return null;
        const r = await tryRoute(
          start.lon + dx,
          start.lat + dy,
          end.lon,
          end.lat,
          viaCoords
        );
        if (r) return r;
      }

      // 도착지 이동
      for (const [dx, dy] of offsets) {
        if (tmapBusy || Date.now() > deadline) return null;
        const r = await tryRoute(
          start.lon,
          start.lat,
          end.lon + dx,
          end.lat + dy,
          viaCoords
        );
        if (r) return r;
      }

      // 둘 다 이동
      for (const [dx, dy] of offsets) {
        if (tmapBusy || Date.now() > deadline) return null;
        const r = await tryRoute(
          start.lon + dx,
          start.lat + dy,
          end.lon + dx,
          end.lat + dy,
          viaCoords
        );
        if (r) return r;
      }

      return null;
    };

// 경유지 주소 → 좌표 변환 (병렬)
    const viaGeocoded = await Promise.all(
      viaPoints
        .filter((addr) => addr?.trim())
        .map((addr) => tryGeocode(cleanAddress(addr)))
    );
    const viaCoords = viaGeocoded.filter(Boolean);
    const viaAllOk = viaCoords.length === viaGeocoded.length; // 경유지 하나라도 좌표를 못 찾으면 구간을 나누지 않는다

    const features = await getRoute(from, to, viaCoords);

    if (!features) {
      console.error("❌ 경로 없음: ROUTE_RETRY_FAIL", { from, to });
      return res.status(200).json({
        distanceKm: "0.0",
        durationMin: 0,
        path: [],
        error: "ROUTE_RETRY_FAIL",
      });
    }

    // =========================
    // 경로 좌표 추출
    // =========================
    const path = [];

    // ⭐ 구간별 교통상황 — segments: [{ c: 0~4, path: [[lng,lat],...] }]
    //   c: 0 정보없음 · 1 원활 · 2 서행 · 3 지체 · 4 정체
    //   Tmap은 LineString마다 traffic: [[시작idx, 끝idx, 혼잡도, 속도], ...]를 준다.
    const segments = [];
    const pushSeg = (c, pts) => {
      if (pts.length < 2) return;
      const last = segments[segments.length - 1];
      if (last && last.c === c) {
        // 같은 색 구간은 이어 붙여 선 개수를 줄인다
        last.path.push(...pts.slice(1));
      } else {
        segments.push({ c, path: pts.slice() });
      }
    };

    features.forEach((f) => {
      if (f.geometry?.type === "LineString") {
        const coords = f.geometry.coordinates || [];
        coords.forEach(([lng, lat]) => {
          path.push([lng, lat]);
        });
        const traffic = f.geometry.traffic || f.properties?.traffic || [];
        if (!Array.isArray(traffic) || !traffic.length) {
          pushSeg(0, coords);
          return;
        }
        let cursor = 0;
        traffic
          .slice()
          .sort((a, b) => a[0] - b[0])
          .forEach(([si, ei, cong]) => {
            const s = Math.max(0, Number(si) || 0);
            const e = Math.min(coords.length - 1, Number(ei) || 0);
            if (s > cursor) pushSeg(0, coords.slice(cursor, s + 1));
            if (e > s) pushSeg(Number(cong) || 0, coords.slice(s, e + 1));
            cursor = Math.max(cursor, e);
          });
        if (cursor < coords.length - 1) pushSeg(0, coords.slice(cursor));
      }
    });

    // =========================
    // 거리 / 시간
    // =========================
    const summaryFeature =
      features.find((f) => f.properties?.totalDistance) ||
      features[0];

    const summary = summaryFeature?.properties || {};

    const distanceKm = summary.totalDistance
      ? (summary.totalDistance / 1000).toFixed(1)
      : "0.0";

    const durationMin = summary.totalTime
  ? Math.round(summary.totalTime / 60)
  : 0;

// 🔥 분 → "X시간 X분" 텍스트 변환
const formatDuration = (min) => {
  if (!min || min <= 0) return "0분";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}분`;
  if (m === 0) return `${h}시간`;
  return `${h}시간 ${m}분`;
};

return res.status(200).json({
  distanceKm,
  durationMin,                        // 기존 숫자값 유지 (혹시 다른 곳에서 쓸 경우 대비)
  durationText: formatDuration(durationMin),  // 🔥 새로 추가
  tollFare: Number.isFinite(Number(summary.totalFare)) ? Number(summary.totalFare) : null, // 💳 2026-11-27 통행료(티맵 · 오더등록 오른쪽 지도)
  path,
  segments,                           // ⭐ 구간별 교통상황(지도 색 표시용)
  ...(req.body?.debugLegs ? { debugFeatures: features.map((f) => [f?.geometry?.type, f?.properties?.pointType || "", f?.properties?.distance ?? "", f?.properties?.time ?? "", (f?.geometry?.coordinates || []).length, f?.properties?.name || f?.properties?.description || ""].join("|")).slice(0, 400), debugVia: viaCoords } : {}),
  legs: viaAllOk ? legsOf(features, viaCoords.length, viaCoords) : null, // 🧭 구간별 거리 · 시간(경유지 있을 때만)
  // 📍 2026-12-03 지도에 경유지 표시용 좌표 — vias 는 보낸 viaPoints(빈 값 뺀) 순서 그대로, 못 찾은 곳은 null
  stops: { from, to, vias: viaGeocoded.map((c) => (c ? { lat: c.lat, lon: c.lon } : null)) },
});

  } catch (e) {
    console.error("❌ route error:", e);

    return res.status(200).json({
      distanceKm: "0.0",
      durationMin: 0,
      path: [],
      error: "SERVER_FAIL",
    });
  }
}
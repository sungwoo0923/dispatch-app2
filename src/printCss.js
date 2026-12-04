// ======================= src/printCss.js =======================
// 🖨 2026-12-04 인쇄 창 공용 표 규칙 — 표 한 줄이 쪽 경계에서 반씩 찍히지 않게, 머리줄은 쪽마다 다시, 합계(tfoot)는 맨 끝에 한 번만
export const PRINT_TABLE_CSS = `@media print{table{page-break-inside:auto}tr,th,td,img{break-inside:avoid;page-break-inside:avoid}thead{display:table-header-group}tfoot{display:table-row-group}}`;
// 넓은 표가 종이 오른쪽에서 잘리지 않게 — 인쇄 직전 종이 폭에 맞춰 줄인다(landscape: A4 가로 · 화면에서 가로/세로를 바꾸는 #orient-style 이 있으면 그것을 따른다)
export const PRINT_FIT_SCRIPT = (landscape = false) => `<script>(function(){var def=${landscape ? 1047 : 718};function fit(){var o=document.getElementById("orient-style"),t=o?o.textContent:"",max=/portrait/.test(t)?718:/landscape/.test(t)?1047:def;document.body.style.zoom="";var w=document.documentElement.scrollWidth;if(w>max)document.body.style.zoom=max/w;}window.addEventListener("beforeprint",fit);window.addEventListener("afterprint",function(){document.body.style.zoom="";});})();<\/script>`;

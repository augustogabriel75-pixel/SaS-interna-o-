import type { Config } from '../types';
import logo from '../assets/logo-vetclin.png';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function textoParaHtml(t: string) {
  return esc(t)
    .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/gm, '$1<i>$2</i>')
    .replace(/\n/g, '<br>');
}

/** Abre uma janela com cabeçalho da clínica e dispara a impressão / salvar em PDF */
export function imprimirDocumento(titulo: string, corpoHtml: string, cfg: Config) {
  const w = window.open('', '_blank', 'width=820,height=1000');
  if (!w) {
    alert('Permita pop-ups para imprimir.');
    return;
  }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<style>
  *{box-sizing:border-box} body{font-family:Inter,Segoe UI,Arial,sans-serif;color:#0f172a;margin:0;padding:32px 40px;font-size:13.5px;line-height:1.55}
  header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #075d9c;padding-bottom:12px;margin-bottom:20px}
  header h1{margin:0;font-size:20px;color:#075d9c} .cab-marca{display:flex;gap:14px;align-items:center} .cab-marca img{height:56px} header small{color:#475569;display:block}
  h2{font-size:16px;margin:0 0 12px;text-transform:uppercase;letter-spacing:.04em}
  h3{font-size:13.5px;margin:18px 0 6px;color:#075d9c;text-transform:uppercase}
  table{width:100%;border-collapse:collapse;margin:6px 0} th,td{border:1px solid #cbd5e1;padding:5px 7px;text-align:left;font-size:12.5px;vertical-align:top} th{background:#f1f5f9}
  .grade{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px}
  .assin{margin-top:60px;text-align:center} .assin div{border-top:1px solid #0f172a;width:280px;margin:0 auto;padding-top:4px}
  .via{break-after:page;margin-bottom:40px} .via:last-of-type{break-after:auto;margin-bottom:0} .via h2{text-align:center;margin-bottom:4px} .via .num-via{text-align:center;margin:0 0 12px;color:#475569}
  .quadro{border:1px solid #64748b;padding:8px 10px;margin-bottom:10px} .quadro h3{margin:0 0 4px} .quadro p{margin:7px 0 0} .prescricao{min-height:260px} .dois{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  footer{margin-top:30px;color:#64748b;font-size:11px;text-align:center}
  @media print{body{padding:12mm}}
</style></head><body>
<header><div class="cab-marca"><img src="${new URL(logo, location.href).href}" alt=""><div><h1>${esc(cfg.clinica)}</h1><small>${esc(cfg.endereco)}</small><small>${esc(cfg.telefone)}</small></div></div><small>Emitido em ${new Date().toLocaleString('pt-BR')}</small></header>
${corpoHtml}
<footer>${esc(cfg.clinica)} • ${esc(cfg.endereco)}</footer>
<script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
</body></html>`);
  w.document.close();
}

/** Cupom estreito para impressora térmica de 80 mm */
export function imprimirTermica(titulo: string, corpoHtml: string, cfg: Config) {
  const w = window.open('', '_blank', 'width=360,height=700');
  if (!w) {
    alert('Permita pop-ups para imprimir.');
    return;
  }
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
<style>@page{size:80mm auto;margin:3mm} *{box-sizing:border-box} body{font-family:Arial,sans-serif;font-size:12px;width:72mm;margin:0 auto;padding:6px 0;color:#000}
h1{font-size:14px;margin:0;text-align:center} p{margin:3px 0} .c{text-align:center} hr{border:0;border-top:1px dashed #000} table{width:100%;border-collapse:collapse} td{padding:2px 0;vertical-align:top} td:last-child{text-align:right;white-space:nowrap} .t td{font-weight:bold;font-size:14px}</style></head><body>
<h1>${esc(cfg.clinica)}</h1><p class="c">${esc(cfg.endereco)}<br>${esc(cfg.telefone)}</p><hr>${corpoHtml}
<script>window.onload=function(){setTimeout(function(){window.print()},250)}</script></body></html>`);
  w.document.close();
}

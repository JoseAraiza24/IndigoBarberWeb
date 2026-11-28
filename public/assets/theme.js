'use strict';
// Aplica la preferencia del navegador antes del primer render.
(() => {
  const root=document.documentElement;
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  const valid=value=>['system','light','dark'].includes(value);
  let source='system';
  try { const stored=localStorage.getItem('indigo.appearance'); if(valid(stored))source=stored; } catch {}
  function apply(value) {
    source=value;
    root.dataset.appearance=value;
    root.dataset.theme=value==='system'?(media.matches?'dark':'light'):value;
    const select=document.getElementById('appearance');
    if(select)select.value=value;
    try { localStorage.setItem('indigo.appearance',value); } catch {}
  }
  apply(source);
  media.addEventListener('change',()=>apply(source));
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('appearance');
    const status = document.getElementById('theme-status');
    select.value = source;
    select.addEventListener('change', () => {
      if (!valid(select.value)) return;
      apply(select.value);
      status.textContent = 'Apariencia ' + select.selectedOptions[0].textContent + ' guardada.';
    });
  });
})();

const input = document.querySelector('.hero-search input');
const results = document.getElementById('searchResults');
const modal = document.getElementById('modal');
const modalTitle = document.getElementById('modalTitle');
const modalContent = document.getElementById('modalContent');
const modalDownload = document.getElementById('modalDownload');

let activeFile = null;

async function search() {
  const q = input.value.trim();
  results.innerHTML = '';
  if (!q) return;

  const r = await fetch(`${BUSCAR_URL}?q=${encodeURIComponent(q)}`);
  if (!r.ok) {
    results.innerHTML = '<li class="result-empty">Error al realizar la búsqueda.</li>';
    return;
  }
  const { resultados } = await r.json();
  if (!resultados.length) {
    results.innerHTML = '<li class="result-empty">Sin resultados.</li>';
    return;
  }
  resultados.forEach(f => {
    const li = document.createElement('li');
    li.className = 'result-item';
    li.style.cursor = 'pointer';
    li.textContent = f.nombre.replace(/\.lrc$/i, '');
    li.addEventListener('click', () => openModal(f));
    results.appendChild(li);
  });
}

function openModal(f) {
  activeFile = f;
  modalTitle.textContent = f.nombre.replace(/\.lrc$/i, '');
  modalContent.textContent = f.contenido;
  modal.classList.remove('hidden');
}

document.querySelector('.hero-search button').addEventListener('click', search);
input.addEventListener('keydown', e => e.key === 'Enter' && search());

document.getElementById('modalClose').addEventListener('click', () => modal.classList.add('hidden'));
modal.addEventListener('click', e => { if (e.target === modal) modal.classList.add('hidden'); });

modalDownload.addEventListener('click', () => {
  window.location.href = activeFile.descargar;
});



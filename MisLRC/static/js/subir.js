const lrcInput       = document.getElementById('lrcInput');
const uploadedSection= document.getElementById('uploadedSection');
const uploadedList   = document.getElementById('uploadedList');

/* Cargar archivos guardados al entrar a la página */
renderList();

lrcInput.addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = ev => {
    const files = getFiles();
    files.unshift({ name: file.name, content: ev.target.result, date: Date.now() });
    saveFiles(files);
    renderList();
  };
  reader.readAsText(file);
});

function getFiles() {
  return JSON.parse(localStorage.getItem('mislrc_files') || '[]');
}
function saveFiles(files) {
  localStorage.setItem('mislrc_files', JSON.stringify(files));
}

function renderList() {
  const files = getFiles();
  if (!files.length) return;

  uploadedSection.classList.remove('hidden');
  uploadedList.innerHTML = '';
  files.forEach(f => {
    const li = document.createElement('li');
    li.className = 'lrc-item';
    li.innerHTML = `<span class="lrc-item-name">${f.name}</span><span class="lrc-item-date">${new Date(f.date).toLocaleDateString()}</span>`;
    uploadedList.appendChild(li);
  });
}

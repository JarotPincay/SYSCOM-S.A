const loginView = document.getElementById('loginView');
const appView = document.getElementById('appView');
const sesionInfo = document.getElementById('sesionInfo');
const statusDiv = document.getElementById('status');

document.getElementById('openPanelBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: 'http://localhost:3000' });
});

async function refrescarVista() {
  const { sesion } = await chrome.runtime.sendMessage({ accion: 'OBTENER_SESION' });
  if (sesion?.access_token) {
    loginView.classList.add('oculto');
    appView.classList.remove('oculto');
    sesionInfo.innerText = `Sesión: ${sesion.email}`;
  } else {
    loginView.classList.remove('oculto');
    appView.classList.add('oculto');
  }
}

document.getElementById('loginBtn').addEventListener('click', async () => {
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  if (!email || !password) {
    statusDiv.innerText = 'Ingresa correo y contraseña.';
    statusDiv.style.color = '#ff4d4f';
    return;
  }

  statusDiv.innerText = 'Iniciando sesión...';
  statusDiv.style.color = '#9ca3af';

  const res = await chrome.runtime.sendMessage({ accion: 'LOGIN', email, password });
  if (res.exito) {
    statusDiv.innerText = '';
    await refrescarVista();
  } else {
    statusDiv.innerText = res.error;
    statusDiv.style.color = '#ff4d4f';
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ accion: 'LOGOUT' });
  await refrescarVista();
});

document.getElementById('extractBtn').addEventListener('click', async () => {
  statusDiv.innerText = 'Iniciando...';
  statusDiv.style.color = '#3ecf8e';

  let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (tab.url && tab.url.includes('srienlinea.sri.gob.ec')) {
    statusDiv.innerText = 'Iniciando extracción...';
    try {
      await chrome.tabs.sendMessage(tab.id, { accion: 'INICIAR_EXTRACCION' });
    } catch {
      statusDiv.innerText = 'No se pudo conectar con la página. Recárgala e inténtalo nuevamente.';
      statusDiv.style.color = '#ff4d4f';
    }
  } else {
    statusDiv.innerText = 'Error: Debes estar en srienlinea.sri.gob.ec';
    statusDiv.style.color = '#ff4d4f';
  }
});

refrescarVista();

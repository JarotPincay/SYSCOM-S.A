document.getElementById('extractBtn').addEventListener('click', async () => {
    const statusDiv = document.getElementById('status');
    statusDiv.innerText = "Iniciando...";

    // Obtener la pestaña activa actual en el navegador
    let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // Validar que el usuario esté en el SRI
    if (tab.url && tab.url.includes("srienlinea.sri.gob.ec")) {
        statusDiv.innerText = "Inyectando raspador...";
        statusDiv.style.color = "#3ecf8e";
        
        // Ejecutar el script que raspará la tabla
        chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['content.js']
        });
    } else {
        statusDiv.innerText = "Error: Debes estar en srienlinea.sri.gob.ec";
        statusDiv.style.color = "#ff4d4f";
    }
});
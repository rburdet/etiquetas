// Service worker: al hacer clic en el ícono de la extensión abre el panel
// en una pestaña propia (la grilla necesita espacio, no entra en un popup).
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('ui/panel.html');
  const abiertas = await chrome.tabs.query({ url });
  if (abiertas.length) {
    chrome.tabs.update(abiertas[0].id, { active: true });
    chrome.windows.update(abiertas[0].windowId, { focused: true });
  } else {
    chrome.tabs.create({ url });
  }
});

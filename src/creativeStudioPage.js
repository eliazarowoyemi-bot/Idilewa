import { validateLearnerProjectBundle, validateSceneDocument } from './creativeStudioValidation.js';

function reportImportError(error, prefix) {
  const detail = error instanceof Error ? error.message : 'The File Could Not Be Read.';
  if (typeof window.notify === 'function') window.notify(`${prefix} ${detail}`);
  else console.error(`${prefix} ${detail}`);
}

function readJsonFile(file, maxBytes) {
  if (!file) throw new Error('Choose A Project File First.');
  if (file.size < 1 || file.size > maxBytes) throw new Error('The Selected File Is Empty Or Too Large.');
  return file.text().then((text) => JSON.parse(text));
}

function installStudioNavigationMenu() {
  const toggle = document.getElementById('studioMenuToggle');
  const menu = document.getElementById('studioNavigationMenu');
  const tabs = document.getElementById('tabs');
  if (!toggle || !menu || !tabs) {
    throw new Error('Creative Studio Navigation Menu Is Missing A Required Control.');
  }

  const isOpen = () => toggle.getAttribute('aria-expanded') === 'true';
  const close = (restoreFocus = false) => {
    menu.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) queueMicrotask(() => toggle.focus());
  };

  menu.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('.Tabs Button')) return;
    queueMicrotask(() => {
      if (menu.hidden) toggle.focus();
    });
  }, true);

  toggle.addEventListener('click', () => {
    const open = !isOpen();
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });

  menu.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('.Tabs Button')) close(true);
    else if (event.target.closest('.Studio-Site-Nav A')) close();
  });

  menu.addEventListener('focusout', (event) => {
    if (!menu.contains(event.relatedTarget) && event.relatedTarget !== toggle) close();
  });

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Node) || !isOpen()) return;
    if (!toggle.contains(event.target) && !menu.contains(event.target)) close();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) close(true);
  });
}

function installLearnerProjectImport() {
  const input = document.getElementById('studioImport114');
  if (!input) throw new Error('Creative Studio Project-Import Control Is Missing.');

  input.onchange = async (event) => {
    const source = event.currentTarget;
    const file = source.files?.[0];
    if (!file) return;
    try {
      const bundle = await readJsonFile(file, 15_000_000);
      const safe = validateLearnerProjectBundle(bundle, file.size);
      if (typeof window.loadProject !== 'function') {
        throw new Error('Project Loading Is Unavailable. Reload The Page And Try Again.');
      }
      if (!window.idilewaCreativeStudioBridge) {
        throw new Error('Project Import Is Unavailable. Reload The Page And Try Again.');
      }
      let previous;
      try {
        previous = new Map([
          ['idilewa-m10', localStorage.getItem('idilewa-m10')],
          ['idilewa-v11-geometry', localStorage.getItem('idilewa-v11-geometry')],
          ['idilewa-v113-mode', localStorage.getItem('idilewa-v113-mode')],
        ]);
      } catch {
        throw new Error('This Browser Does Not Allow Access To Local Project Storage.');
      }
      try {
        localStorage.setItem('idilewa-m10', safe.project);
        if (safe.geometry) localStorage.setItem('idilewa-v11-geometry', safe.geometry);
        else localStorage.removeItem('idilewa-v11-geometry');
        if (safe.mode) localStorage.setItem('idilewa-v113-mode', safe.mode);
        else localStorage.removeItem('idilewa-v113-mode');
      } catch (error) {
        const rollbackErrors = [];
        for (const [key, value] of previous) {
          try {
            if (value === null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
          } catch (rollbackError) {
            rollbackErrors.push(rollbackError);
          }
        }
        const recovery = rollbackErrors.length ? ' Some prior settings could not be restored.' : '';
        throw new Error(`Browser storage is unavailable or full. Free space, then import again. ${error.message}${recovery}`);
      }
      window.idilewaCreativeStudioBridge.setMotion(safe.motion);
      window.loadProject();
      if (typeof window.notify !== 'function') throw new Error('Import Status Notifications Are Unavailable.');
      window.notify('Project Imported On This Device.');
    } catch (error) {
      reportImportError(error, 'Could Not Import This Project.');
    } finally {
      source.value = '';
    }
  };
}

function installSceneImport() {
  if (typeof window.sceneImportJSON !== 'function') {
    throw new Error('Creative Studio Scene-Import Action Is Missing.');
  }

  window.sceneImportJSON = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) {
        input.remove();
        return;
      }
      try {
        const documentData = await readJsonFile(file, 15_000_000);
        const safe = validateSceneDocument(documentData);
        window.idilewaCreativeStudioBridge.importScene(safe.scene, safe.camera, safe.dialogue);
        window.notify?.('Scene Imported On This Device.');
      } catch (error) {
        reportImportError(error, 'Could Not Import This Scene.');
      } finally {
        input.value = '';
        input.remove();
      }
    });
    document.body.append(input);
    input.click();
  };
}

installStudioNavigationMenu();
installLearnerProjectImport();
installSceneImport();

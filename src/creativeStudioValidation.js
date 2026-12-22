const MAX_FILE_BYTES = 15_000_000;
const MAX_GEOMETRY_BYTES = 8_000_000;
const COLOR_PATTERN = /^#[\da-f]{6}$/i;
const SCENE_NAMES = new Set(['classroom', 'village', 'forest', 'city', 'beach', 'space']);
const OBJECT_KINDS = new Set([
  'person', 'table', 'chair', 'sofa', 'shelf', 'bed', 'plant', 'lamp',
  'rug', 'tree', 'house', 'car', 'ball', 'drawing',
]);
const LANGUAGES = new Set(['en', 'yo', 'ig', 'ha', 'sw']);
const MOTIONS = new Set(['bounce', 'spin', 'sway', 'slide', 'pulse']);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireRecord(value, label) {
  if (!isRecord(value)) throw new Error(`${label} must be an object.`);
  return value;
}

function requireText(value, label, maxLength, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new Error(`${label} must be text no longer than ${maxLength} characters.`);
  }
  return value;
}

function requireNumber(value, label, min, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be a number from ${min} to ${max}.`);
  }
  return value;
}

function requireBoolean(value, label, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`${label} must be true or false.`);
  return value;
}

function requireColor(value, label, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !COLOR_PATTERN.test(value)) {
    throw new Error(`${label} must be a six-digit colour value.`);
  }
  return value;
}

function validateCamera(value) {
  const camera = requireRecord(value, 'Camera');
  return {
    yaw: requireNumber(camera.yaw, 'Camera Angle', -1_000_000, 1_000_000),
    pitch: requireNumber(camera.pitch, 'Camera Tilt', -1.6, 1.6),
    zoom: requireNumber(camera.zoom, 'Camera Zoom', 0.1, 10),
  };
}

function validateSceneItems(value, label = 'Scene Items') {
  if (!Array.isArray(value) || value.length > 500) {
    throw new Error(`${label} must contain no more than 500 objects.`);
  }

  return value.map((item, index) => {
    const object = requireRecord(item, `${label} item ${index + 1}`);
    if (typeof object.id !== 'string' || !/^[a-z\d_-]{1,80}$/i.test(object.id)) {
      throw new Error(`${label} item ${index + 1} has an invalid ID.`);
    }
    if (!OBJECT_KINDS.has(object.kind)) {
      throw new Error(`${label} item ${index + 1} has an unsupported object type.`);
    }

    const validated = {
      id: object.id,
      kind: object.kind,
      x: requireNumber(object.x, 'Object X Position', -5, 5),
      z: requireNumber(object.z, 'Object Z Position', -5, 5),
      scale: requireNumber(object.scale, 'Object Size', 0.2, 5),
      rot: requireNumber(object.rot, 'Object Rotation', -3_600, 3_600),
    };

    if (object.name !== undefined) validated.name = requireText(object.name, 'Object Name', 80);
    if (object.visible !== undefined) validated.visible = requireBoolean(object.visible, 'Object Visibility');
    if (object.locked !== undefined) validated.locked = requireBoolean(object.locked, 'Object Lock State');
    if (object.labels !== undefined) {
      const labels = requireRecord(object.labels, 'Object Names');
      validated.labels = {};
      for (const [language, name] of Object.entries(labels)) {
        if (!LANGUAGES.has(language)) throw new Error('An Object Name Uses An Unsupported Language.');
        validated.labels[language] = requireText(name, 'Object Name', 80);
      }
    }
    return validated;
  });
}

function sanitizeJson(value, depth = 0, budget = { nodes: 0 }, fieldName = '') {
  budget.nodes += 1;
  if (budget.nodes > 200_000 || depth > 12) throw new Error('Project Data Is Too Complex To Import.');
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const maxLength = fieldName === 'img' ? MAX_FILE_BYTES : 2_000;
    if (value.length > maxLength) throw new Error('A Project Text Field Is Too Long.');
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Project Numbers Must Be Finite.');
    return value;
  }
  if (Array.isArray(value)) {
    const maxLength = fieldName === 'triangles' ? 50_000
      : fieldName === 'vertices' ? 10_000
        : 5_000;
    if (value.length > maxLength) throw new Error('A Project List Is Too Large.');
    return value.map((entry) => sanitizeJson(entry, depth + 1, budget));
  }
  if (!isRecord(value)) throw new Error('Project Data Contains An Unsupported Value.');
  const clean = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!/^[\w-]{1,80}$/.test(key) || ['__proto__', 'prototype', 'constructor'].includes(key)) {
      throw new Error('Project Data Contains An Invalid Field Name.');
    }
    clean[key] = sanitizeJson(entry, depth + 1, budget, key);
  }
  return clean;
}

function validateGeometry(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' || raw.length > MAX_GEOMETRY_BYTES) {
    throw new Error('3D Geometry Is Too Large To Import.');
  }

  let geometry;
  try {
    geometry = JSON.parse(raw);
  } catch {
    throw new Error('3D Geometry Is Not Valid JSON.');
  }
  requireRecord(geometry, '3D geometry');
  if (geometry.paths !== undefined) {
    if (!Array.isArray(geometry.paths) || geometry.paths.length > 2_000) {
      throw new Error('3D Drawing Paths Exceed The Import Limit.');
    }
    for (const path of geometry.paths) {
      requireRecord(path, 'Drawing Path');
      if (!Array.isArray(path.points) || path.points.length > 5_000) {
        throw new Error('A Drawing Path Has Too Many Points.');
      }
    }
  }
  if (geometry.mesh?.parts !== undefined) {
    if (!Array.isArray(geometry.mesh.parts) || geometry.mesh.parts.length > 1_800) {
      throw new Error('3D Model Parts Exceed The Import Limit.');
    }
    for (const part of geometry.mesh.parts) {
      requireRecord(part, '3D Model Part');
      if (!Array.isArray(part.vertices) || part.vertices.length > 10_000
        || !Array.isArray(part.triangles) || part.triangles.length > 50_000) {
        throw new Error('A 3D Model Part Is Too Complex To Import.');
      }
    }
  }
  return JSON.stringify(sanitizeJson(geometry));
}

function validateMode(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' || raw.length > 2_000) throw new Error('Studio Settings Are Too Large.');
  let mode;
  try {
    mode = JSON.parse(raw);
  } catch {
    throw new Error('Studio Settings Are Not Valid JSON.');
  }
  requireRecord(mode, 'Studio Settings');
  if (!['drawing', 'toon', 'both'].includes(mode.mode)
    || !MOTIONS.has(mode.motion)) throw new Error('Studio Settings Contain An Unsupported Option.');
  return JSON.stringify({
    mode: mode.mode,
    motion: mode.motion,
    speed: requireNumber(mode.speed, 'Drawing Speed', 0.25, 4),
    amplitude: requireNumber(mode.amplitude, 'Drawing Movement Amount', 0.1, 2),
  });
}

function validateProjectState(raw) {
  let project;
  try {
    project = JSON.parse(raw);
  } catch {
    throw new Error('The Saved Project Is Not Valid JSON.');
  }
  requireRecord(project, 'Saved Project');
  if (!Array.isArray(project.layers) || project.layers.length < 1 || project.layers.length > 50) {
    throw new Error('A Project Must Contain Between 1 And 50 Drawing Layers.');
  }

  const layers = project.layers.map((layer, index) => {
    requireRecord(layer, `Drawing layer ${index + 1}`);
    if (typeof layer.img !== 'string'
      || layer.img.length > MAX_FILE_BYTES
      || !/^data:image\/png;base64,[\da-z+/]+=*$/i.test(layer.img)) {
      throw new Error(`Drawing layer ${index + 1} does not contain a valid PNG image.`);
    }
    return {
      name: requireText(layer.name, `Drawing layer ${index + 1} name`, 80, `Layer ${index + 1}`),
      visible: requireBoolean(layer.visible, 'Layer Visibility', true),
      locked: requireBoolean(layer.locked, 'Layer Lock State', false),
      img: layer.img,
    };
  });

  if (!Number.isInteger(project.activeLayer) || project.activeLayer < 0 || project.activeLayer >= layers.length) {
    throw new Error('The Active Drawing Layer Is Invalid.');
  }
  if (project.scene !== undefined && !SCENE_NAMES.has(project.scene)) {
    throw new Error('The Project Uses An Unsupported Scene.');
  }
  const safeProject = sanitizeJson(project);
  safeProject.layers = layers;
  safeProject.sceneItems = validateSceneItems(project.sceneItems || [], 'Project Scene Items');
  if (project.camera !== undefined) safeProject.camera = validateCamera(project.camera);
  if (project.roomColour !== undefined) safeProject.roomColour = requireColor(project.roomColour, 'Room Colour');
  if (project.roomEnabled !== undefined) safeProject.roomEnabled = requireBoolean(project.roomEnabled, 'Room Visibility');
  if (project.gridSnap !== undefined) safeProject.gridSnap = requireBoolean(project.gridSnap, 'Grid Snapping');
  if (project.dialogue !== undefined) safeProject.dialogue = requireText(project.dialogue, 'Story Dialogue', 500);
  return JSON.stringify(safeProject);
}

export function validateSceneDocument(document) {
  requireRecord(document, 'Scene File');
  if (document.format !== 'idilewa-scene' || document.version !== 2) {
    throw new Error('This Is Not A Supported Ìdíléwa Scene File.');
  }
  const scene = requireRecord(document.scene, 'Scene');
  if (scene.scene !== undefined && !SCENE_NAMES.has(scene.scene)) {
    throw new Error('The Scene Uses An Unsupported Environment.');
  }
  const safeScene = {
    items: validateSceneItems(scene.items, 'Scene Items'),
    roomEnabled: requireBoolean(scene.roomEnabled, 'Room Visibility', true),
    roomColour: requireColor(scene.roomColour, 'Room Colour', '#e8c68c'),
    scene: scene.scene || 'village',
    gridSnap: requireBoolean(scene.gridSnap, 'Grid Snapping', true),
  };
  return {
    scene: safeScene,
    camera: validateCamera(document.camera),
    dialogue: requireText(document.dialogue, 'Story Dialogue', 500, ''),
  };
}

export function validateLearnerProjectBundle(bundle, fileSize) {
  requireRecord(bundle, 'Project File');
  if (bundle.version !== '11.4') throw new Error('This Is Not A Supported Ìdíléwa Project File.');
  if (!Number.isInteger(fileSize) || fileSize < 1 || fileSize > MAX_FILE_BYTES) {
    throw new Error('Project Files Must Be Smaller Than 15 MB.');
  }
  if (typeof bundle.project !== 'string') throw new Error('The Project Data Is Missing.');
  return {
    project: validateProjectState(bundle.project),
    geometry: validateGeometry(bundle.geometry),
    mode: validateMode(bundle.mode),
    motion: bundle.motion === undefined || bundle.motion === null
      ? { sceneMotion114: 'bounce', sceneSpeed114: 1, sceneAmount114: 0.65 }
      : (() => {
        const motion = requireRecord(bundle.motion, 'Scene Animation Settings');
        if (!MOTIONS.has(motion.sceneMotion114)) throw new Error('The Scene Animation Is Unsupported.');
        return {
          sceneMotion114: motion.sceneMotion114,
          sceneSpeed114: requireNumber(motion.sceneSpeed114, 'Scene Animation Speed', 0.25, 4),
          sceneAmount114: requireNumber(motion.sceneAmount114, 'Scene Movement Amount', 0.1, 2),
        };
      })(),
  };
}

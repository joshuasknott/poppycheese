import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Mobile detection for performance optimization
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || 
                 (navigator.maxTouchPoints && navigator.maxTouchPoints > 2 && /MacIntel/.test(navigator.platform));

console.log('Device detected:', isMobile ? 'Mobile' : 'Desktop', '- Quality settings adjusted accordingly');

// Debug counter for mobile
let frameCount = 0;

// 1. Core Scene Setup
const scene = new THREE.Scene();
// Background will be set by HDRI loader or fallback

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  10000
);
camera.position.set(0, 11, 15);
camera.lookAt(0, 5, -20); // Look more horizontally towards the game area

// CORRECTED: The Audio Listener must be created and added to the camera
// BEFORE any Audio objects try to use it.
const listener = new THREE.AudioListener();
camera.add(listener);

const renderer = new THREE.WebGLRenderer({ antialias: !isMobile });
renderer.setSize(window.innerWidth, window.innerHeight);

// Enable shadows only on desktop for better mobile performance
if (!isMobile) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
}

document.body.appendChild(renderer.domElement);

// Create OrbitControls for Photo Mode
const controls = new OrbitControls(camera, renderer.domElement);
controls.enabled = false; // Disabled during gameplay

// Load HDRI for background and environment lighting
const exrLoader = new EXRLoader();
console.log('Loading restaurant HDRI...');
exrLoader.load('/hdri/restaurant.exr', (texture) => {
  console.log('HDRI texture loaded:', texture);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  
  // Force set the background and environment
  scene.background = texture;
  scene.environment = texture;
  
  console.log('Restaurant HDRI background set successfully');
  console.log('Scene background is now:', scene.background);
}, undefined, (error) => {
  console.error('Error loading restaurant HDRI:', error);
  // Fallback to the creamy yellow background
  scene.background = new THREE.Color(0xFFFDD0);
  console.log('Using fallback background color');
});

// Post-processing Setup
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

// Add bloom effect only on desktop for better mobile performance
if (!isMobile) {
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.35, // strength
    0.4, // radius
    0.9 // threshold
  );
  composer.addPass(bloomPass);
}

// 2. Loaders and Reusable Materials
const textureLoader = new THREE.TextureLoader();
const audioLoader = new THREE.AudioLoader();
const gltfLoader = new GLTFLoader();

// Load the cheese 3D model
let cheeseModel = null;
gltfLoader.load('/models/cheese/scene.gltf', (gltf) => {
  cheeseModel = gltf.scene;
}, undefined, (error) => {
  console.error('Error loading cheese model:', error);
});

// Load the mousetrap 3D model
let mousetrapModel = null;
gltfLoader.load('/models/mousetrap/scene.gltf', (gltf) => {
  mousetrapModel = gltf.scene;
}, undefined, (error) => {
  console.error('Error loading mousetrap model:', error);
});

// Load the knife 3D model
let knifeModel = null;
gltfLoader.load('/models/knife/scene.gltf', (gltf) => {
  knifeModel = gltf.scene;
}, undefined, (error) => {
  console.error('Error loading knife model:', error);
});

// Load the chef 3D model
let chefModel = null;
console.log('Attempting to load chef model from /models/chef/scene.gltf');

// Load chef texture first
const chefTexture = textureLoader.load('/models/chef/textures/Material0_diffuse.jpeg');
chefTexture.flipY = false; // GLTF textures are typically not flipped

gltfLoader.load('/models/chef/scene.gltf', (gltf) => {
  console.log('Chef GLTF loaded successfully:', gltf);
  const chef = gltf.scene;
  
  // First, center the model and get its actual size
  const box = new THREE.Box3().setFromObject(chef);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  
  console.log('Original chef center:', center);
  console.log('Original chef size:', size);
  
  // Center the chef model at its origin
  chef.position.sub(center);
  
  // Scale the chef to tower over the board - 2x bigger than before
  const maxDimension = Math.max(size.x, size.y, size.z);
  const targetSize = 50; // Make chef 2x larger than previous size (was 25)
  const scale = targetSize / maxDimension;
  chef.scale.setScalar(scale);
  
  console.log('Applied scale:', scale);
  
  // Position the chef at the far end of the chopping board
  chef.position.set(0, 0, -80); // Position at the very end of the long board
  chef.rotation.y = 0; // Face towards the board and player
  
  console.log('Final chef position:', chef.position);
  
  // Apply textures and fix materials
  let meshCount = 0;
  chef.traverse((child) => {
    if (child.isMesh) {
      meshCount++;
      child.castShadow = true;
      child.receiveShadow = true;
      
      // Apply chef texture and fix materials
      if (child.material) {
        // Clone material to avoid affecting other objects
        child.material = child.material.clone();
        
        // Apply the chef texture
        child.material.map = chefTexture;
        child.material.needsUpdate = true;
        
        // Fix material properties
        child.material.envMapIntensity = 0.3;
        child.material.side = THREE.FrontSide;
        
        console.log('Applied chef texture to mesh:', child.name);
      }
    }
  });
  
  console.log(`Chef model has ${meshCount} meshes with textures applied`);
  scene.add(chef);
  chefModel = chef;
  console.log('Chef model centered, scaled, textured, and added to scene successfully');
}, undefined, (error) => {
  console.error('Error loading chef model:', error);
});

const cheeseCollectibleTexture = textureLoader.load('/textures/cheese.jpg');
const cheeseCollectibleMaterial = new THREE.MeshLambertMaterial({ map: cheeseCollectibleTexture });

const collectSound = new THREE.Audio(listener); // Now this works, because listener exists.
audioLoader.load('/sounds/collect.mp3', function(buffer) {
  collectSound.setBuffer(buffer);
  collectSound.setLoop(false);
  collectSound.setVolume(0.5);
});

// 3. Lighting
const ambientLight = new THREE.AmbientLight(0x404040, 1.0);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
directionalLight.position.set(5, 20, 10);
directionalLight.castShadow = true;
directionalLight.shadow.camera.left = -30;
directionalLight.shadow.camera.right = 30;
directionalLight.shadow.camera.top = 30;
directionalLight.shadow.camera.bottom = -30;
directionalLight.shadow.camera.far = 500;
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
scene.add(directionalLight);

// 4. Game Objects
// Load the chopping board 3D model
gltfLoader.load('/models/board/scene.gltf', (gltf) => {
  const board = gltf.scene;
  
  // Scale and position the board
  board.scale.set(25, 25, 200); // Make board much larger and longer
  board.position.y = 0; // Position board flat at ground level
  
  // Enable shadows for all meshes in the model
  board.traverse((child) => {
    if (child.isMesh) {
      child.receiveShadow = true;
      child.castShadow = true;
    }
  });
  
  scene.add(board);
}, undefined, (error) => {
  console.error('Error loading board model:', error);
});

// Load the Poppy Mouse 3D model
let poppy = null;
gltfLoader.load('/models/mouse/scene.gltf', (gltf) => {
  poppy = gltf.scene;
  console.log('Poppy mouse model loaded successfully:', poppy ? 'YES' : 'NO');
  
  // Load the custom texture for Poppy Mouse
  const mouseTextureLoader = new THREE.TextureLoader();
  const poppyMouseTexture = mouseTextureLoader.load('/models/mouse/textures/poppy_mouse_texture.png');
  
  // Traverse the model to find and replace materials with custom texture
  poppy.traverse((child) => {
    if ((child.isMesh || child.isSkinnedMesh) && child.material) {
      // Apply custom texture to the material
      child.material.map = poppyMouseTexture;
      child.material.needsUpdate = true;
      
      // Disable shadow casting, but allow receiving shadows
      child.castShadow = false;
      child.receiveShadow = true;
    }
  });
  
  // Position and scale the mouse model
  poppy.position.set(0, 1.5, 0); // Raised higher to sit properly on the board
  poppy.scale.setScalar(2.5); // Reduce mouse size for better proportions
  poppy.rotation.y = Math.PI; // Rotate 180 degrees to face away from camera
  
  scene.add(poppy);
}, undefined, (error) => {
  console.error('Error loading mouse model:', error);
});

// 5. Game State and Variables
let gameRunning = false;
const moveSpeed = 0.3;
const gameSpeed = 0.12;
const cheeses = [];
const obstacles = [];
const knives = [];
let score = 0;
let highScore = 0;
const keys = { a: new Set(), d: new Set() };

// Jump mechanics variables
let velocityY = 0;
let isJumping = false;
const gravity = 0.015;
const playerBaseY = 1.5; // Updated to match new mouse position

// 6. Game Logic Functions
function spawnCheese() {
  if (!gameRunning || !cheeseModel) return;

  // Clone the 3D cheese model
  const cheese = cheeseModel.clone();
  
  if (isMobile) console.log('Spawning cheese');

  // Position and scale the cheese - spawn on the chopping board
  cheese.position.x = (Math.random() - 0.5) * 12; // Wider spawn range to match larger board
  cheese.position.y = 1.8; // Raised higher to sit properly on top of the board without phasing
  cheese.position.z = -70 + (Math.random() - 0.5) * 10; // Add some Z variation to prevent merging
  cheese.scale.setScalar(2.0); // Make cheese even bigger for better visibility

  // Enable shadows for all meshes in the cheese model
  cheese.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  scene.add(cheese);
  cheeses.push(cheese);
}

function spawnObstacle() {
  if (!gameRunning || !mousetrapModel) return;

  // Clone the 3D mousetrap model
  const obstacle = mousetrapModel.clone();
  
  if (isMobile) console.log('Spawning mousetrap obstacle');

  // Position and scale the mousetrap - spawn on the chopping board
  obstacle.position.x = (Math.random() - 0.5) * 12; // Wider spawn range to match larger board
  obstacle.position.y = 1.5; // Raised higher to sit properly on top of the board without phasing
  obstacle.position.z = -70 + (Math.random() - 0.5) * 10; // Add some Z variation to prevent merging
  obstacle.scale.setScalar(3.0); // Make mousetrap even bigger for better visibility

  // Enable shadows for all meshes in the mousetrap model
  obstacle.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  scene.add(obstacle);
  obstacles.push(obstacle);
}

function spawnKnife() {
  if (!gameRunning || !knifeModel) return;

  // Clone the 3D knife model
  const knife = knifeModel.clone();
  
  if (isMobile) console.log('Spawning knife');

  // Rotate the knife to lie flat on the board (90 degrees on X-axis)
  knife.rotation.x = Math.PI / 2;

  // Position and scale the knife - spawn on the chopping board
  knife.position.x = 0; // Center knife on board to ensure it doesn't go off edges
  knife.position.y = 1.3; // Raised higher to sit properly on top of the board without phasing
  knife.position.z = -70 + (Math.random() - 0.5) * 8; // Add some Z variation to prevent merging
  knife.scale.set(8.0, 3.0, 3.0); // Slightly smaller width but taller, uniform Y and Z scaling

  // Enable shadows for all meshes in the knife model
  knife.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  scene.add(knife);
  knives.push(knife);
}

function updateScoreboard() {
  const currentScoreElement = document.getElementById('current-score');
  const highScoreElement = document.getElementById('high-score');
  currentScoreElement.textContent = `Score: ${score}`;
  highScoreElement.textContent = `Best: ${highScore}`;
}

function loadHighScore() {
  const saved = localStorage.getItem('poppyHighScore');
  highScore = saved ? parseInt(saved) : 0;
  updateScoreboard();
}

function saveHighScore() {
  localStorage.setItem('poppyHighScore', highScore.toString());
}

function gameOver() {
  setPlaying(false);
  
  // Enable Photo Mode (OrbitControls)
  controls.enabled = true;
  
  // Update high score if needed
  if (score > highScore) {
    highScore = score;
    saveHighScore();
    updateScoreboard();
  }
  
  // Update game over screen
  const finalScoreElement = document.getElementById('final-score');
  const highScoreDisplayElement = document.getElementById('high-score-display');
  const winScreen = document.getElementById('win-screen');
  
  finalScoreElement.textContent = `Final Score: ${score}`;
  highScoreDisplayElement.textContent = `High Score: ${highScore}`;
  winScreen.style.display = 'flex';
  restartButton.focus();
}

function checkCollision(obj1, obj2) {
  if (!obj1 || !obj2) {
    if (isMobile) console.log('Collision check: null object detected', obj1 ? 'obj1 exists' : 'obj1 is null', obj2 ? 'obj2 exists' : 'obj2 is null');
    return false;
  }
  
  // Primary method: Distance-based collision (more reliable on mobile)
  const distance = obj1.position.distanceTo(obj2.position);
  const collisionThreshold = 1.5; // Adjust this value for sensitivity
  
  if (distance < collisionThreshold) {
    if (isMobile) console.log('Distance collision detected! Distance:', distance.toFixed(2));
    return true;
  }
  
  // Fallback method: Box3 collision (for desktop/when models load properly)
  try {
    const box1 = new THREE.Box3().setFromObject(obj1);
    const box2 = new THREE.Box3().setFromObject(obj2);
    
    // Check if boxes are valid
    if (box1.isEmpty() || box2.isEmpty()) {
      if (isMobile) console.log('Using distance-only collision (empty bounding boxes)');
      return false; // Already checked distance above
    }
    
    const boxCollision = box1.intersectsBox(box2);
    if (boxCollision && isMobile) console.log('Box collision detected!');
    return boxCollision;
    
  } catch (error) {
    if (isMobile) console.log('Box collision failed, using distance-only result:', distance < collisionThreshold);
    return false; // Already checked distance above
  }
}

// 7. Event Listeners
const leftControl = document.getElementById('left-control');
const rightControl = document.getElementById('right-control');
const jumpControl = document.getElementById('jump-control');

function releaseInputs() {
  keys.a.clear();
  keys.d.clear();
}

function setPlaying(playing) {
  gameRunning = playing;
  releaseInputs();
  for (const button of [leftControl, rightControl, jumpControl]) {
    button.disabled = !playing;
  }
}

function jump() {
  if (gameRunning && !isJumping) {
    velocityY = 0.4;
    isJumping = true;
  }
}

window.addEventListener('blur', releaseInputs);
document.addEventListener('visibilitychange', () => {
  lastFrameTime = null;
  if (document.hidden) releaseInputs();
});

window.addEventListener('keydown', (event) => {
  if (!gameRunning || event.repeat) return;
  const key = event.key.toLowerCase();
  if (key === 'a' || key === 'd') keys[key].add('keyboard');
  if (key === ' ' && !(event.target instanceof HTMLButtonElement)) jump();
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'a' || key === 'd') keys[key].delete('keyboard');
});

// Keep simultaneous touches and keyboard holds independent.
for (const [button, held] of [[leftControl, keys.a], [rightControl, keys.d]]) {
  button.addEventListener('pointerdown', (event) => {
    if (!gameRunning || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    held.add(event.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(type, (event) => held.delete(event.pointerId));
  }
  // Keyboard and assistive button activation moves one frame.
  button.addEventListener('click', (event) => {
    if (gameRunning && event.detail === 0) held.add('step');
  });
}

jumpControl.addEventListener('pointerdown', (event) => {
  if (event.button === 0) jump();
});
jumpControl.addEventListener('click', (event) => {
  if (event.detail === 0) jump();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// 8. Main Animation Loop
// Preserve the original 60 Hz physics, including collision checks on every step.
const stepsPerSecond = 60;
const maxFrameMs = 250; // At most 15 steps per render. Drop excess time after stalls.
const spawners = [
  { spawn: spawnCheese, interval: 1790 },
  { spawn: spawnObstacle, interval: 3525 },
  { spawn: spawnKnife, interval: 5765 },
];
let lastFrameTime = null;
let elapsedMs = 0;
let tick = 0;

function animate(now) {
  requestAnimationFrame(animate);

  // Debug logging for mobile (every 60 rendered frames)
  if (isMobile) {
    frameCount++;
    if (frameCount % 60 === 0) {
      console.log('Game running:', gameRunning, '- Poppy loaded:', poppy ? 'YES' : 'NO', '- Frame:', frameCount);
      if (poppy) {
        console.log('Poppy position:', poppy.position.x.toFixed(2), poppy.position.y.toFixed(2), poppy.position.z.toFixed(2));
      }
    }
  }

  advanceGame(now);
  // Keep Photo Mode rendering after game over.
  controls.update();
  composer.render();
}

function advanceGame(now) {
  if (!gameRunning || document.hidden) return;
  // The first frame after a start, retry or visibility change anchors the clock.
  if (lastFrameTime !== null) {
    elapsedMs += Math.min(now - lastFrameTime, maxFrameMs);
  }
  lastFrameTime = now;

  const targetTick = Math.floor(elapsedMs * stepsPerSecond / 1000);
  while (gameRunning && tick < targetTick) {
    tick++;
    const simulationMs = tick * 1000 / stepsPerSecond;
    for (const spawner of spawners) {
      if (simulationMs >= spawner.nextAt) {
        spawner.spawn();
        spawner.nextAt += spawner.interval;
      }
    }

    // Player Movement (only if poppy is loaded)
    if (poppy) {
      if (keys.a.size && poppy.position.x > -8) { // Adjusted boundaries for larger board
        poppy.position.x -= moveSpeed;
      }
      if (keys.d.size && poppy.position.x < 8) { // Adjusted boundaries for larger board
        poppy.position.x += moveSpeed;
      }

      // Jump physics
      if (isJumping) {
        velocityY -= gravity; // Apply gravity
      }
      
      // Update vertical position
      poppy.position.y += velocityY;
      
      // Ground check
      if (poppy.position.y <= playerBaseY) {
        poppy.position.y = playerBaseY;
        velocityY = 0;
        isJumping = false;
      }

      // Player Tilt Animation
      let targetRotation = 0;
      if (keys.a.size) {
        targetRotation = 0.2; // Tilt left
      } else if (keys.d.size) {
        targetRotation = -0.2; // Tilt right
      }
      
      keys.a.delete('step');
      keys.d.delete('step');

      // Smooth rotation using lerp
      poppy.rotation.z = THREE.MathUtils.lerp(poppy.rotation.z, targetRotation, 0.1);
    }

    // Move and Check Cheese
    for (let i = cheeses.length - 1; i >= 0; i--) {
      const cheese = cheeses[i];
      cheese.position.z += gameSpeed * 4;

      if (cheese.position.z > 30) { // Let objects travel much further before removal
        scene.remove(cheese);
        cheeses.splice(i, 1);
        continue;
      }

      if (poppy && checkCollision(poppy, cheese)) {
        if (isMobile) {
          console.log('Cheese collision detected! Score:', score + 1);
          console.log('Poppy position:', poppy.position.x.toFixed(2), poppy.position.y.toFixed(2), poppy.position.z.toFixed(2));
          console.log('Cheese position:', cheese.position.x.toFixed(2), cheese.position.y.toFixed(2), cheese.position.z.toFixed(2));
        }
        
        if (collectSound.buffer && !collectSound.isPlaying) {
          collectSound.play();
        }

        score++;
        updateScoreboard();
        
        // Add pop animation to scoreboard
        const scoreboardElement = document.getElementById('scoreboard');
        scoreboardElement.classList.add('pop');
        setTimeout(() => {
          scoreboardElement.classList.remove('pop');
        }, 200);
        
        scene.remove(cheese);
        cheeses.splice(i, 1);
      }
    }

    // Move and Check Obstacles
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obstacle = obstacles[i];
      obstacle.position.z += gameSpeed * 4;

      if (obstacle.position.z > 30) { // Let objects travel much further before removal
        scene.remove(obstacle);
        obstacles.splice(i, 1);
        continue;
      }

      // Check collision between player and obstacle (mousetrap)
      if (poppy && checkCollision(poppy, obstacle)) {
        if (isMobile) console.log('Mousetrap collision detected! Game Over');
        gameOver();
        return;
      }
    }

    // Move and Check Knives
    for (let i = knives.length - 1; i >= 0; i--) {
      const knife = knives[i];
      knife.position.z += gameSpeed * 4;

      if (knife.position.z > 30) { // Let objects travel much further before removal
        scene.remove(knife);
        knives.splice(i, 1);
        continue;
      }

      // Check collision between player and knife
      if (poppy && checkCollision(poppy, knife)) {
        if (isMobile) console.log('Knife collision detected! Game Over');
        gameOver();
        return;
      }
    }
  }
}

// 9. Game Start Function
function startGame() {
  // Reset game state
  score = 0;
  setPlaying(true);
  velocityY = 0;
  isJumping = false;
  if (poppy) {
    poppy.position.set(0, playerBaseY, 0);
    poppy.rotation.z = 0;
  }
  controls.target.set(0, 0, 0);
  loadHighScore();
  
  // Reset camera to fixed static position
  camera.position.set(0, 11, 15);
  camera.lookAt(0, 5, -20); // Look more horizontally towards the game area
  
  // Disable Photo Mode (OrbitControls) during gameplay
  controls.enabled = false;
  
  // Clear any existing objects
  cheeses.forEach(cheese => scene.remove(cheese));
  obstacles.forEach(obstacle => scene.remove(obstacle));
  knives.forEach(knife => scene.remove(knife));
  cheeses.length = 0;
  obstacles.length = 0;
  knives.length = 0;
  
  lastFrameTime = null;
  elapsedMs = 0;
  tick = 0;
  for (const spawner of spawners) spawner.nextAt = spawner.interval;
}

// 10. Start Screen Logic
const startButton = document.getElementById('start-button');
const restartButton = document.getElementById('restart-button');

startButton.addEventListener('click', () => {
  startButton.blur();
  const startScreen = document.getElementById('start-screen');
  startScreen.style.display = 'none';
  startGame();
});

restartButton.addEventListener('click', () => {
  // Release focus before hiding the button so an immediate Space reaches the game.
  restartButton.blur();
  const winScreen = document.getElementById('win-screen');
  winScreen.style.display = 'none';
  startGame();
});

// Load high score on page load
loadHighScore();

// Start the main animation loop
animate();
import * as THREE from 'three';

async function bootstrap() {
  const canvas = document.getElementById('render-canvas');
  if (!canvas) return;

  const {
    GameScene,
    PlatformManager,
    SpecialPlatformController,
    WorldBuilder,
    ExplorerCharacter,
    JumpController,
    ClimbingSystem,
    MovementController,
    ThirdPersonCamera,
    CheckpointManager,
    ProgressionManager,
    HudController,
    DesktopControls,
    MobileControls,
    AudioManager,
    MenuController,
    GameManager
  } = window.Cloudbound;

  const gameScene = new GameScene(canvas);
  const audio = new AudioManager();
  const platformManager = new PlatformManager(gameScene);
  const specialPlatforms = new SpecialPlatformController(platformManager, audio);

  const world = new WorldBuilder(gameScene, platformManager);
  const { checkpoints: checkpointDefs } = world.build();

  const character = new ExplorerCharacter(gameScene.scene);
  await character.load();

  const jumpController = new JumpController(audio);
  const climbingSystem = new ClimbingSystem(platformManager, audio);
  const movement = new MovementController(
    platformManager,
    specialPlatforms,
    jumpController,
    character,
    audio,
    climbingSystem
  );
  const camera = new ThirdPersonCamera(gameScene.camera, platformManager);
  const checkpoints = new CheckpointManager(gameScene.scene, checkpointDefs, audio);
  const progression = new ProgressionManager();

  let manager = null;

  const hud = new HudController({
    onPause: () => manager?.pause(),
    onRespawnCheckpoint: () => manager?.respawnAtCheckpoint(),
    onMuteToggle: () => audio.toggleMute()
  });

  const menus = new MenuController({
    onUiClick: () => audio.playClick(),
    onPlay: () => manager?.startNewClimb(),
    onContinue: () => manager?.continueClimb(),
    onNewClimb: () => manager?.startNewClimb(),
    onResume: () => manager?.resume(),
    onRespawnCheckpoint: () => manager?.respawnAtCheckpoint(),
    onReturnMainMenu: () => manager?.returnToMainMenu(),
    onExploreSummit: () => manager?.exploreSummit(),
    onSettingChange: (key, val) => manager?.updateSetting(key, val)
  });

  const controls = new DesktopControls(canvas, {
    onLook: (dx, dy) => camera.rotate(dx, dy),
    onZoom: (deltaY) => camera.zoom(deltaY),
    onCameraReset: () => manager?.resetCameraBehind(),
    onPauseToggle: () => manager?.togglePause(),
    onCheckpointRespawn: () => manager?.respawnAtCheckpoint(),
    onMuteToggle: () => {
      const muted = audio.toggleMute();
      hud.setMutedIcon(muted);
    }
  });

  const mobileControls = new MobileControls({
    onLook: (dx, dy) => camera.rotate(dx, dy),
    onCameraReset: () => manager?.resetCameraBehind(),
    onPortraitPause: () => manager?.setPortraitPaused(true),
    onLandscapeResume: () => manager?.setPortraitPaused(false)
  });

  manager = new GameManager({
    gameScene,
    platformManager,
    specialPlatforms,
    world,
    character,
    movement,
    camera,
    checkpoints,
    progression,
    hud,
    menus,
    controls,
    mobileControls,
    audio
  });

  await manager.init();

  const timer = new THREE.Timer();
  function animate(time) {
    requestAnimationFrame(animate);
    timer.update(time);
    const dt = Math.min(timer.getDelta(), 0.05);
    manager.step(dt);
    gameScene.render();
  }
  requestAnimationFrame(animate);
}

bootstrap();

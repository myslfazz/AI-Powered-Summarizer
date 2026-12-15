import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCcw, ChevronDown, ChevronUp, Layers, Sparkles } from 'lucide-react';
import type { KnowledgeGraphData, KnowledgeNode } from '../types/summarizer';

interface KnowledgeGraph3DProps {
  graph: KnowledgeGraphData;
  selectedTopic: string | null;
  onSelectTopic: (topicLabel: string | null) => void;
  isAnalyzing?: boolean;
}

const CATEGORY_COLORS: Record<KnowledgeNode['category'], number> = {
  core: 0x06b6d4, // Electric Cyan
  financial: 0x10b981, // Emerald
  risk: 0xef4444, // Crimson
  strategy: 0x38bdf8, // Sky Blue
  technical: 0xf59e0b, // Amber
};

const CATEGORY_HEX: Record<KnowledgeNode['category'], string> = {
  core: '#06B6D4',
  financial: '#10B981',
  risk: '#EF4444',
  strategy: '#38BDF8',
  technical: '#F59E0B',
};

// Pre-allocated math helpers outside render loop (zero GC)
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const KnowledgeGraph3D: React.FC<KnowledgeGraph3DProps> = ({
  graph,
  selectedTopic,
  onSelectTopic,
  isAnalyzing = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredNode, setHoveredNode] = useState<KnowledgeNode | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const selectedTopicRef = useRef<string | null>(selectedTopic);
  selectedTopicRef.current = selectedTopic;

  const isAnalyzingRef = useRef<boolean>(isAnalyzing);
  isAnalyzingRef.current = isAnalyzing;

  const onSelectTopicRef = useRef(onSelectTopic);
  onSelectTopicRef.current = onSelectTopic;

  const resetCameraFnRef = useRef<(() => void) | null>(null);
  const focusNodeFnRef = useRef<((nodeId: string) => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 300);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x070b12, 1);

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    const handleContextRestored = () => {
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b12);
    scene.fog = new THREE.FogExp2(0x070b12, 0.042);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 100);
    camera.position.set(0, 2.2, 10.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.5;
    controls.maxDistance = 18;
    controls.enablePan = false;

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0f172a, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 1.5);
    keyLight.position.set(6, 9, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x06b6d4, 1.2);
    rimLight.position.set(-7, -3, -6);
    scene.add(rimLight);

    // Subtle spatial reference grid beneath the semantic prism
    const gridHelper = new THREE.GridHelper(18, 24, 0x164e63, 0x0f172a);
    gridHelper.position.y = -3.4;
    const gridMat = gridHelper.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.45;
    scene.add(gridHelper);

    // Build Graph Group
    const graphGroup = new THREE.Group();
    scene.add(graphGroup);

    // Ambient geometric Document Prism core at center when nodes exist
    const prismGroup = new THREE.Group();
    const prismGeo = new THREE.OctahedronGeometry(0.85, 0);
    const prismMat = new THREE.MeshPhysicalMaterial({
      color: 0x0891b2,
      metalness: 0.25,
      roughness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.55 : 0.78,
    });
    const prismCore = new THREE.Mesh(prismGeo, prismMat);
    const prismWireGeo = new THREE.OctahedronGeometry(1.12, 0);
    const prismWireMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    });
    const prismWire = new THREE.Mesh(prismWireGeo, prismWireMat);
    prismGroup.add(prismCore, prismWire);
    graphGroup.add(prismGroup);

    // Node positioning using deterministic spherical Fibonacci distribution
    const nodes = graph.nodes || [];
    const nodePositions = new Map<string, THREE.Vector3>();
    const nodeGroups: Array<{
      node: KnowledgeNode;
      group: THREE.Group;
      hitMesh: THREE.Mesh;
      coreMat: THREE.MeshPhysicalMaterial;
      ringMesh: THREE.Mesh;
      basePos: THREE.Vector3;
    }> = [];
    const clickableMeshes: THREE.Object3D[] = [];
    const disposables: Array<{ dispose: () => void }> = [
      prismGeo,
      prismMat,
      prismWireGeo,
      prismWireMat,
    ];

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    nodes.forEach((node, idx) => {
      const count = Math.max(nodes.length, 1);
      const y = count === 1 ? 0 : 1 - (idx / (count - 1)) * 2;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * idx;
      const spread = 3.2 + (idx % 2) * 0.75;
      const pos = new THREE.Vector3(
        Math.cos(theta) * radiusAtY * spread,
        y * 2.15,
        Math.sin(theta) * radiusAtY * spread
      );
      nodePositions.set(node.id, pos);

      const nGroup = new THREE.Group();
      nGroup.position.copy(pos);

      const scaleBase = 0.26 + Math.min(Math.max(node.weight, 3), 10) * 0.025;
      const colorHex = CATEGORY_COLORS[node.category] ?? 0x06b6d4;

      // Part 1: Inner PBR physical core sphere
      const sphereGeo = new THREE.SphereGeometry(scaleBase, 24, 24);
      const coreMat = new THREE.MeshPhysicalMaterial({
        color: colorHex,
        emissive: colorHex,
        emissiveIntensity: 0.22,
        metalness: 0.2,
        roughness: 0.18,
        clearcoat: 1.0,
      });
      const sphereMesh = new THREE.Mesh(sphereGeo, coreMat);

      // Part 2: Metallic orbital collar ring
      const ringGeo = new THREE.TorusGeometry(scaleBase * 1.48, 0.028, 12, 36);
      const ringMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.85,
        roughness: 0.22,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2.4;
      ringMesh.rotation.y = idx * 0.6;

      // Part 3: Invisible simplified raycast target sphere (layer 1)
      const hitGeo = new THREE.SphereGeometry(scaleBase * 2.0, 12, 12);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.layers.set(1);
      hitMesh.userData.node = node;
      hitMesh.userData.nodeGroup = nGroup;

      nGroup.add(sphereMesh, ringMesh, hitMesh);
      graphGroup.add(nGroup);

      clickableMeshes.push(hitMesh);
      nodeGroups.push({
        node,
        group: nGroup,
        hitMesh,
        coreMat,
        ringMesh,
        basePos: pos.clone(),
      });
      disposables.push(sphereGeo, coreMat, ringGeo, ringMat, hitGeo, hitMat);
    });

    // Build glowing semantic edges + connections to central prism
    const edgeLinesGeo: THREE.BufferGeometry[] = [];
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.34,
    });
    const coreEdgeMat = new THREE.LineBasicMaterial({
      color: 0x334155,
      transparent: true,
      opacity: 0.4,
    });
    disposables.push(edgeMat, coreEdgeMat);

    for (const edge of graph.edges || []) {
      const p1 = nodePositions.get(edge.source);
      const p2 = nodePositions.get(edge.target);
      if (p1 && p2) {
        const lGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
        const line = new THREE.Line(lGeo, edgeMat);
        graphGroup.add(line);
        edgeLinesGeo.push(lGeo);
        disposables.push(lGeo);
      }
    }

    nodePositions.forEach((pos) => {
      const cGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), pos]);
      const cLine = new THREE.Line(cGeo, coreEdgeMat);
      graphGroup.add(cLine);
      edgeLinesGeo.push(cGeo);
      disposables.push(cGeo);
    });

    // Smooth camera focus target state
    let cameraGoalPos: THREE.Vector3 | null = null;
    let targetGoal: THREE.Vector3 | null = null;

    resetCameraFnRef.current = () => {
      cameraGoalPos = new THREE.Vector3(0, 2.2, 10.5);
      targetGoal = new THREE.Vector3(0, 0, 0);
      requestRender();
    };

    focusNodeFnRef.current = (nodeId: string) => {
      const pos = nodePositions.get(nodeId);
      if (!pos) return;
      _tmpVecA.copy(pos).applyMatrix4(graphGroup.matrixWorld);
      targetGoal = _tmpVecA.clone();
      _tmpVecB.copy(_tmpVecA).normalize().multiplyScalar(5.8);
      cameraGoalPos = _tmpVecA.clone().add(_tmpVecB);
      cameraGoalPos.y += 1.2;
      requestRender();
    };

    controls.addEventListener('start', () => {
      // Cancel scripted camera transition immediately so user controls never fight
      cameraGoalPos = null;
      targetGoal = null;
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster setup
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();
    let lastHoverRaycast = 0;

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverRaycast < 45) return;
      lastHoverRaycast = now;

      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const hitNode = hits[0].object.userData.node as KnowledgeNode;
        renderer.domElement.style.cursor = 'pointer';
        setHoveredNode(hitNode);
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredNode(null);
      }
    };

    let pointerDownPos = { x: 0, y: 0 };
    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return; // Was an orbit drag, not click

      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const hitNode = hits[0].object.userData.node as KnowledgeNode;
        const nextTopic = selectedTopicRef.current === hitNode.label ? null : hitNode.label;
        onSelectTopicRef.current(nextTopic);
        if (nextTopic) {
          focusNodeFnRef.current?.(hitNode.id);
        } else {
          resetCameraFnRef.current?.();
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // Resize observer for responsive container
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 280);
        const h = Math.max(entry.contentRect.height, 260);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    // Paced animation & software-WebGL compliant render loop
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateSceneState(delta: number, elapsed: number) {
      const analyzing = isAnalyzingRef.current;
      if (!prefersReducedMotion) {
        const spinSpeed = analyzing ? 0.95 : 0.14;
        graphGroup.rotation.y += delta * spinSpeed;
        prismGroup.rotation.x += delta * (analyzing ? 1.2 : 0.25);
      }

      const activeLabel = selectedTopicRef.current;
      for (let i = 0; i < nodeGroups.length; i++) {
        const item = nodeGroups[i];
        const isSelected = activeLabel === item.node.label;
        const targetScale = isSelected ? 1.38 : activeLabel ? 0.85 : 1.0;
        const pulse = analyzing ? 1 + Math.sin(elapsed * 5 + i) * 0.12 : 1;
        const s = THREE.MathUtils.damp(item.group.scale.x, targetScale * pulse, 8, delta);
        item.group.scale.setScalar(s);
        item.coreMat.emissiveIntensity = isSelected ? 0.85 : activeLabel ? 0.08 : 0.25;
        if (!prefersReducedMotion) {
          item.ringMesh.rotation.z += delta * (isSelected ? 1.6 : 0.45);
        }
      }

      if (cameraGoalPos && targetGoal) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraGoalPos.x, 5.5, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraGoalPos.y, 5.5, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraGoalPos.z, 5.5, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, targetGoal.x, 5.5, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, targetGoal.y, 5.5, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, targetGoal.z, 5.5, delta);

        if (camera.position.distanceTo(cameraGoalPos) < 0.05) {
          cameraGoalPos = null;
          targetGoal = null;
        }
      }

      controls.update();
    }

    let renderBusy = false;
    let renderDirty = false;
    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const delta = Math.min(clock.getDelta(), 0.1);
        const elapsed = clock.getElapsedTime();
        updateSceneState(delta, elapsed);
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      updateSceneState(delta, elapsed);
      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (prefersReducedMotion) {
      controls.addEventListener('change', requestRender);
      requestRender();
    } else {
      tick();
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      gridHelper.geometry.dispose();
      if (Array.isArray(gridHelper.material)) {
        gridHelper.material.forEach((m) => m.dispose());
      } else {
        gridHelper.material.dispose();
      }
      renderer.dispose();
    };
  }, [graph]);

  const activeNode =
    graph.nodes.find((n) => n.label === selectedTopic) || hoveredNode || null;

  return (
    <div className="relative w-full h-[400px] lg:h-[440px] rounded-2xl overflow-hidden border border-slate-800/90 bg-[#070B12]">
      {/* Dedicated WebGL Mount Container or Static 2D Fallback */}
      {webglUnavailable ? (
        <div className="w-full h-full p-6 flex flex-col justify-center items-center gap-4 bg-[#0B1120]">
          <p className="text-sm font-medium text-slate-300">Semantic Topic Clusters</p>
          <div className="flex flex-wrap justify-center gap-2 max-w-lg">
            {graph.nodes.map((node) => (
              <button
                key={node.id}
                onClick={() => onSelectTopic(selectedTopic === node.label ? null : node.label)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  selectedTopic === node.label
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {node.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div ref={mountRef} className="w-full h-full" />
      )}

      {/* Top-Left Minimal Semantic Overlay (solid/rgba dark surface, NO backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 z-10 flex flex-col gap-1.5 max-w-[290px]">
        <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B1120]/90 border border-slate-700/80 text-xs text-slate-200">
          <Layers className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-medium whitespace-nowrap">3D Semantic Knowledge Graph</span>
        </div>

        {activeNode && (
          <div className="pointer-events-auto p-3 rounded-xl bg-[#0B1120]/95 border border-cyan-500/40 text-xs shadow-lg">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: CATEGORY_HEX[activeNode.category] }}
                />
                {activeNode.label}
              </span>
              <span className="font-mono text-[11px] text-cyan-300 tabular-nums">
                {activeNode.citationRef}
              </span>
            </div>
            <p className="text-slate-300 leading-relaxed">{activeNode.summary}</p>
          </div>
        )}
      </div>

      {/* Top-Right Analyzing Indicator (clean static icon + label, no pulsing dots) */}
      {isAnalyzing && (
        <div className="pointer-events-none absolute top-3.5 right-3.5 z-10 px-3 py-1.5 rounded-lg bg-[#0B1120]/92 border border-cyan-500/50 text-xs text-cyan-300 flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 animate-spin" />
          <span>Mapping Semantic Nodes</span>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center max-w-[94%]">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="px-3 py-1 rounded-t-lg bg-[#0B1120]/95 border border-b-0 border-slate-700/80 text-[11px] font-medium text-slate-300 hover:text-cyan-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Graph Nodes</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1120]/95 border border-slate-700/80 shadow-xl">
            {graph.nodes.map((node) => {
              const isSelected = selectedTopic === node.label;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    const next = isSelected ? null : node.label;
                    onSelectTopic(next);
                    if (next) {
                      focusNodeFnRef.current?.(node.id);
                    } else {
                      resetCameraFnRef.current?.();
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/70'
                      : 'bg-slate-900/90 text-slate-300 border border-slate-800 hover:border-slate-600 hover:text-white'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: CATEGORY_HEX[node.category] }}
                  />
                  <span>{node.label}</span>
                </button>
              );
            })}

            <div className="h-4 w-px bg-slate-800 mx-1 hidden sm:block" />

            <button
              type="button"
              onClick={() => {
                onSelectTopic(null);
                resetCameraFnRef.current?.();
              }}
              className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-900 text-slate-300 border border-slate-700 hover:border-cyan-500/60 hover:text-cyan-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              title="Reset 3D camera & clear topic filter"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{selectedTopic ? 'Reset Filter' : 'Reset Orbit'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

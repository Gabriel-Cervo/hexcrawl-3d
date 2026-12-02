import { useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { hexKey } from '../../lib/hexMath';
import type { HexMapData, HexTile } from '../../types/map';
import { Atmosphere } from './Atmosphere';
import { HexCell3D } from './HexCell3D';
import { PartyToken } from './PartyToken';

interface HexMapSceneProps {
  map: HexMapData;
  isGmView: boolean;
  selectedKey: string | null;
  showLabels: boolean;
  suppressHtml: boolean;
  cameraResetTick: number;
  onSelectHex: (hex: HexTile | null) => void;
}

const DEFAULT_CAM_POS = new THREE.Vector3(0, 15.8, 16.8);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0, 0.35, 0);

/**
 * Base hexagonal chanfrada de diorama alinhada exatamente (+30°) com os 6 lados
 * do disco de hexágonos pointy-top.
 */
function DioramaPlinth({ radius }: { radius: number }) {
  const outer = (radius + 0.92) * 2.12;
  return (
    <group position={[0, -1.25, 0]} rotation={[0, Math.PI / 6, 0]}>
      {/* Corpo principal de ardósia escura */}
      <mesh receiveShadow>
        <cylinderGeometry args={[outer, outer * 1.04, 0.85, 6]} />
        <meshStandardMaterial color="#182234" roughness={0.85} metalness={0.12} />
      </mesh>
      {/* Topo da mesa */}
      <mesh position={[0, 0.43, 0]} receiveShadow>
        <cylinderGeometry args={[outer * 0.985, outer * 0.985, 0.04, 6]} />
        <meshStandardMaterial color="#273449" roughness={0.72} metalness={0.18} />
      </mesh>
      {/* Friso sutil dourado/bronze emoldurando o tabuleiro */}
      <mesh position={[0, 0.452, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
        <ringGeometry args={[outer * 0.972, outer * 0.992, 6]} />
        <meshStandardMaterial color="#b08a47" metalness={0.55} roughness={0.4} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function CameraController({ resetTick }: { resetTick: number }) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const animatingRef = useRef(false);
  const { camera } = useThree();

  useEffect(() => {
    if (resetTick > 0) {
      animatingRef.current = true;
    }
  }, [resetTick]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;
    const dt = Math.min(delta, 0.05);
    camera.position.lerp(DEFAULT_CAM_POS, dt * 6);
    controlsRef.current.target.lerp(DEFAULT_CAM_TARGET, dt * 6);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(DEFAULT_CAM_POS) < 0.08 &&
      controlsRef.current.target.distanceTo(DEFAULT_CAM_TARGET) < 0.08
    ) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={7}
      maxDistance={36}
      maxPolarAngle={Math.PI / 2.25}
      minPolarAngle={0.28}
      target={[DEFAULT_CAM_TARGET.x, DEFAULT_CAM_TARGET.y, DEFAULT_CAM_TARGET.z]}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}

export function HexMapScene({
  map,
  isGmView,
  selectedKey,
  showLabels,
  suppressHtml,
  cameraResetTick,
  onSelectHex,
}: HexMapSceneProps) {
  return (
    <div className="h-full w-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{
          position: [DEFAULT_CAM_POS.x, DEFAULT_CAM_POS.y, DEFAULT_CAM_POS.z],
          fov: 36,
          near: 0.5,
          far: 140,
        }}
        onPointerMissed={() => onSelectHex(null)}
      >
        <Atmosphere preset={map.atmosphere} />

        <group>
          <DioramaPlinth radius={map.radius} />

          {map.hexes.map((hex) => {
            const key = hexKey(hex.q, hex.r);
            return (
              <HexCell3D
                key={key}
                hex={hex}
                isGmView={isGmView}
                isSelected={selectedKey === key}
                showLabels={showLabels}
                suppressHtml={suppressHtml}
                atmosphere={map.atmosphere}
                onSelect={(clicked) => onSelectHex(clicked)}
              />
            );
          })}

          <PartyToken partyHex={map.partyHex} hexes={map.hexes} />
        </group>

        <CameraController resetTick={cameraResetTick} />
      </Canvas>
    </div>
  );
}

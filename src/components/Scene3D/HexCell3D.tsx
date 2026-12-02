import { Suspense, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { getCatalogItem, SPECIAL_MODELS } from '../../data/catalog';
import { heightLevelToY, HEX_OUTER_RADIUS, hexToWorld } from '../../lib/hexMath';
import type { AtmospherePreset, HexTile, VisibilityState } from '../../types/map';
import { GltfModel } from './GltfModel';
import { FogCloud } from './FogCloud';

interface HexCell3DProps {
  hex: HexTile;
  isGmView: boolean;
  isSelected: boolean;
  showLabels: boolean;
  suppressHtml: boolean;
  atmosphere: AtmospherePreset;
  onSelect: (hex: HexTile) => void;
}

const FLOOR_Y = -0.85;

const VISIBILITY_RING_COLORS: Record<VisibilityState, string> = {
  hidden: '#64748b',
  rumored: '#f59e0b',
  terrain: '#38bdf8',
  populated: '#34d399',
};

function HexOutlineRing({
  y,
  color,
  opacity = 0.85,
  scale = 0.96,
}: {
  y: number;
  color: string;
  opacity?: number;
  scale?: number;
}) {
  const geometry = useMemo(() => {
    const inner = HEX_OUTER_RADIUS * (scale - 0.07);
    const outer = HEX_OUTER_RADIUS * scale;
    const geo = new THREE.RingGeometry(inner, outer, 6);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI / 6);
    return geo;
  }, [scale]);

  return (
    <mesh geometry={geometry} position={[0, y, 0]}>
      <meshBasicMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} />
    </mesh>
  );
}

function HiddenBaseCylinder({ y }: { y: number }) {
  return (
    <mesh position={[0, y - 0.55, 0]} receiveShadow>
      <cylinderGeometry args={[HEX_OUTER_RADIUS * 0.99, HEX_OUTER_RADIUS * 0.99, 1.1, 6]} />
      <meshStandardMaterial color="#b9cadc" roughness={0.95} metalness={0.02} />
    </mesh>
  );
}

export function HexCell3D({
  hex,
  isGmView,
  isSelected,
  showLabels,
  suppressHtml,
  atmosphere,
  onSelect,
}: HexCell3DProps) {
  const [hovered, setHovered] = useState(false);
  const poiGroupRef = useRef<THREE.Group>(null);
  const poiScaleAnim = useRef(0);

  const { x, z } = useMemo(() => hexToWorld(hex.q, hex.r), [hex.q, hex.r]);

  const isPlayerHidden = !isGmView && hex.visibility === 'hidden';
  const isPlayerRumored = !isGmView && hex.visibility === 'rumored';

  const topY = isPlayerHidden ? 0.15 : heightLevelToY(hex.heightLevel);
  const pedestalDepth = Math.max(0.05, topY - 1.0 - FLOOR_Y);

  const baseItem = getCatalogItem(hex.baseTile) ?? getCatalogItem('grass')!;
  const terrainItem = getCatalogItem(hex.terrainFeature);
  const poiItem = getCatalogItem(hex.poiModel);

  const showTerrain = Boolean(terrainItem) && (isGmView || hex.visibility !== 'hidden');
  const showPoi = Boolean(poiItem) && (isGmView || hex.visibility === 'populated');

  const poiTargetScale = poiItem ? (hex.poiScale ?? poiItem.defaultScale ?? 0.85) : 0;

  // Tint sutil para inverno / rumor preservando cores vivas das construções
  const terrainTint = isPlayerRumored
    ? '#8da2bc'
    : atmosphere === 'yule'
      ? '#dbe8f6'
      : undefined;

  const poiOpacity = isGmView && hex.visibility !== 'populated' ? 0.62 : 1;

  useFrame((_, delta) => {
    const g = poiGroupRef.current;
    if (!g) return;
    const dt = Math.min(delta, 0.05);
    const target = showPoi ? poiTargetScale : 0;
    poiScaleAnim.current = THREE.MathUtils.lerp(poiScaleAnim.current, target, dt * 7);
    g.scale.setScalar(Math.max(0.001, poiScaleAnim.current));
    g.visible = poiScaleAnim.current > 0.01;
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (isPlayerHidden) return;
    onSelect(hex);
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!isPlayerHidden) {
      setHovered(true);
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = () => {
    setHovered(false);
    document.body.style.cursor = 'auto';
  };

  const labelText = isGmView
    ? hex.title || hex.rumorTitle || ''
    : hex.visibility === 'populated'
      ? hex.title
      : hex.visibility === 'rumored'
        ? hex.rumorTitle || '?'
        : '';

  const showFloatingLabel =
    !suppressHtml &&
    showLabels &&
    Boolean(labelText) &&
    (isGmView || hex.visibility === 'populated' || hex.visibility === 'rumored');

  const isTallPoi = Boolean(hex.poiModel?.startsWith('castle_') || hex.poiModel?.startsWith('tower_'));
  const labelHeight = topY + (showPoi ? (isTallPoi ? 3.55 : 2.35) : 1.55);

  return (
    <group
      position={[x, 0, z]}
      onClick={handleClick}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      <Suspense fallback={null}>
        {isPlayerHidden ? (
          <HiddenBaseCylinder y={topY} />
        ) : (
          <group position={[0, topY, 0]}>
            {/* Pedestal hexagonal preenchendo a altura real sem vãos */}
            {pedestalDepth > 0.06 && (
              <GltfModel
                path={SPECIAL_MODELS.pedestal}
                position={[0, -0.98, 0]}
                scale={[1, pedestalDepth + 0.15, 1]}
                tint={terrainTint}
              />
            )}

            {/* Tile Base (grama, água, rio, estrada) */}
            <GltfModel
              path={baseItem.path}
              rotation={[0, hex.baseRotation * (Math.PI / 3), 0]}
              tint={terrainTint}
            />

            {/* Elemento natural de terreno (florestas, colinas, montanhas, juncos) */}
            {showTerrain && terrainItem && (
              <GltfModel
                path={terrainItem.path}
                rotation={[0, hex.terrainRotation * (Math.PI / 3), 0]}
                tint={terrainTint}
                opacity={isPlayerRumored ? 0.78 : 1}
              />
            )}

            {/* Miniatura 3D do POI (com animação pop-in) */}
            <group ref={poiGroupRef}>
              {poiItem && (
                <GltfModel
                  path={poiItem.path}
                  position={[0, poiItem.yOffset ?? 0, 0]}
                  rotation={[0, hex.poiRotation * (Math.PI / 3), 0]}
                  opacity={poiOpacity}
                />
              )}
            </group>
          </group>
        )}

        {/* Fog of War 3D em nuvens low-poly */}
        <FogCloud
          q={hex.q}
          r={hex.r}
          visibility={hex.visibility}
          isGmView={isGmView}
          topY={topY}
        />
      </Suspense>

      {/* Indicador discreto de estado de Fog na visão do Mestre */}
      {isGmView && (
        <HexOutlineRing
          y={topY + 0.025}
          color={VISIBILITY_RING_COLORS[hex.visibility]}
          opacity={isSelected ? 0.95 : 0.45}
          scale={0.95}
        />
      )}

      {/* Destaque de Hover ou Seleção */}
      {(hovered || isSelected) && !isPlayerHidden && (
        <HexOutlineRing
          y={topY + 0.045}
          color={isSelected ? '#fbbf24' : '#ffffff'}
          opacity={isSelected ? 0.98 : 0.75}
          scale={0.98}
        />
      )}

      {/* Marcador flutuante '?' para hexes em estado Rumor (quando nomes estiverem ocultos) */}
      {!suppressHtml && hex.visibility === 'rumored' && !showFloatingLabel && (
        <Html
          position={[0, topY + 1.85, 0]}
          center
          distanceFactor={16}
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full font-serif text-[13px] font-bold shadow-lg backdrop-blur-md"
            style={{
              background: 'var(--ui-surface-strong)',
              border: '1.5px solid var(--ui-accent)',
              color: 'var(--ui-accent)',
            }}
          >
            ?
          </div>
        </Html>
      )}

      {/* Rótulo flutuante limpo harmonizado com o tema Claro/Escuro */}
      {showFloatingLabel && (
        <Html
          position={[0, labelHeight, 0]}
          center
          distanceFactor={17}
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="flex flex-col items-center">
            <div
              className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide shadow-md backdrop-blur-md transition-opacity"
              style={{
                background: 'var(--ui-surface-strong)',
                border:
                  hex.visibility === 'rumored'
                    ? '1.5px solid var(--ui-accent)'
                    : '1px solid var(--ui-border)',
                color:
                  hex.visibility === 'rumored'
                    ? 'var(--ui-accent)'
                    : isGmView && hex.visibility !== 'populated'
                      ? 'var(--ui-muted)'
                      : 'var(--ui-text)',
                opacity: isGmView && hex.visibility !== 'populated' ? 0.88 : 1,
              }}
            >
              {hex.visibility === 'rumored' ? `? ${labelText}` : labelText}
            </div>
            <div
              className="-mt-0.5 h-1.5 w-1.5 rotate-45"
              style={{
                background: 'var(--ui-surface-strong)',
                borderRight:
                  hex.visibility === 'rumored'
                    ? '1.5px solid var(--ui-accent)'
                    : '1px solid var(--ui-border)',
                borderBottom:
                  hex.visibility === 'rumored'
                    ? '1.5px solid var(--ui-accent)'
                    : '1px solid var(--ui-border)',
              }}
            />
          </div>
        </Html>
      )}
    </group>
  );
}

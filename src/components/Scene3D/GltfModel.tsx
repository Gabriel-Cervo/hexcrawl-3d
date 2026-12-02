import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { SPECIAL_MODELS } from '../../data/catalog';

interface GltfModelProps {
  path: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  opacity?: number;
  tint?: string;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export function GltfModel({
  path,
  position,
  rotation,
  scale = 1,
  opacity = 1,
  tint,
  castShadow = true,
  receiveShadow = true,
}: GltfModelProps) {
  const { scene } = useGLTF(path);

  const cloned = useMemo(() => {
    const clone = scene.clone(true);
    const needsCustomMaterial = opacity < 0.999 || Boolean(tint);

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = castShadow && opacity >= 0.5;
        mesh.receiveShadow = receiveShadow;

        if (needsCustomMaterial && mesh.material) {
          const applyMat = (orig: THREE.Material) => {
            const mat = orig.clone() as THREE.MeshStandardMaterial;
            if (tint) {
              mat.color = mat.color.clone().multiply(new THREE.Color(tint));
            }
            if (opacity < 0.999) {
              mat.transparent = true;
              mat.opacity = opacity;
              mat.depthWrite = opacity > 0.7;
            }
            return mat;
          };

          mesh.material = Array.isArray(mesh.material)
            ? mesh.material.map(applyMat)
            : applyMat(mesh.material);
        }
      }
    });

    return clone;
  }, [scene, opacity, tint, castShadow, receiveShadow]);

  return (
    <primitive
      object={cloned}
      position={position}
      rotation={rotation}
      scale={scale}
    />
  );
}

// Pré-carrega os modelos estruturais mais usados
useGLTF.preload('/models/kaykit/tiles/base/hex_grass.gltf');
useGLTF.preload(SPECIAL_MODELS.pedestal);
useGLTF.preload(SPECIAL_MODELS.cloudBig);
useGLTF.preload(SPECIAL_MODELS.cloudSmall);
useGLTF.preload(SPECIAL_MODELS.partyFlag);

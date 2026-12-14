// Vorlagen für den schnellen Einstieg
import * as THREE from 'three';
import { drillObjects } from './drill.js';

const ICON = {
  empty: '<rect x="20" y="12" width="60" height="46" rx="4" stroke-dasharray="4 3"/>',
  box: '<path d="M22 30l28-12 28 12v20L50 62 22 50z M22 30l28 12 28-12 M50 42v20"/><path d="M58 14l18-6 14 6-18 6z"/>',
  hook: '<path d="M30 10h10v42h28v-10h8v18H30z"/><circle cx="35" cy="20" r="2.5"/><circle cx="35" cy="34" r="2.5"/>',
  sign: '<rect x="12" y="22" width="76" height="26" rx="6"/><circle cx="21" cy="35" r="3"/><path d="M34 29v12M34 29l8 12V29M48 41l5-12 5 12M50 37h6M62 41V29l5 7 5-7v12M78 29h-5v12h5M73 35h4"/>',
  bracket: '<path d="M20 54h56v-8H32V14h-12z"/><path d="M32 46l14 0-14-16z"/><circle cx="26" cy="22" r="4"/>',
};

function mk(o, idRef) { return { id: idRef.n++, rot: [0, 0, 0], color: '#2e86ab', hole: false, ...o }; }

export const TEMPLATES = [
  { key: 'empty', title: 'Leeres Projekt', text: 'Mit leerer Arbeitsebene starten.', icon: ICON.empty, build: () => ({ objects: [], groups: {}, title: 'Bauteil' }) },
  {
    key: 'box', title: 'Box mit Deckel', text: 'Abgerundete Dose mit Steckdeckel, Wand 2 mm.', icon: ICON.box,
    build: () => {
      const id = { n: 1 };
      const objects = [
        mk({ type: 'box', name: 'Außen', size: [60, 40, 30], pos: [0, 0, 15], round: 4, edgeMode: 'vertical', edgeType: 'round', color: '#3bb273', groupId: 'g1' }, id),
        mk({ type: 'box', name: 'Innen', size: [56, 36, 30], pos: [0, 0, 17], round: 2, edgeMode: 'vertical', edgeType: 'round', hole: true, groupId: 'g1' }, id),
        mk({ type: 'box', name: 'Deckelplatte', size: [60, 40, 2], pos: [0, 50, 1], round: 4, edgeMode: 'vertical', edgeType: 'round', color: '#3bb273', groupId: 'g2' }, id),
        mk({ type: 'box', name: 'Steckrand', size: [55.6, 35.6, 3], pos: [0, 50, 3.5], round: 2, edgeMode: 'vertical', edgeType: 'round', color: '#3bb273', groupId: 'g2' }, id),
      ];
      return { objects, groups: { g1: { id: 'g1', name: 'Box', color: '#3bb273', hole: false }, g2: { id: 'g2', name: 'Deckel', color: '#3bb273', hole: false } }, title: 'Box mit Deckel' };
    },
  },
  {
    key: 'hook', title: 'Wandhaken', text: 'Haken mit zwei Senkbohrungen für Holzschrauben.', icon: ICON.hook,
    build: () => {
      const id = { n: 1 };
      const objects = [
        mk({ type: 'box', name: 'Rückwand', size: [30, 5, 60], pos: [0, 2.5, 30], color: '#e4572e' }, id),
        mk({ type: 'box', name: 'Arm', size: [30, 35, 6], pos: [0, -12.5, 3], color: '#e4572e' }, id),
        mk({ type: 'box', name: 'Spitze', size: [30, 6, 16], pos: [0, -27, 8], round: 2, edgeMode: 'all', edgeType: 'round', color: '#e4572e' }, id),
      ];
      const groups = {};
      for (const [i, z] of [[1, 26], [2, 48]]) {
        const gid = 'g' + i;
        groups[gid] = { id: gid, name: `Schraubloch ${i}`, hole: true, color: '#5c6b7a' };
        for (const o of drillObjects({ point: new THREE.Vector3(0, 0, z), normal: new THREE.Vector3(0, -1, 0), preset: 'wood', thickness: 5 })) {
          objects.push(mk({ ...o, groupId: gid }, id));
        }
      }
      return { objects, groups, title: 'Wandhaken' };
    },
  },
  {
    key: 'sign', title: 'Namensschild', text: 'Schild mit erhabenem Text und Loch für den Schlüsselring.', icon: ICON.sign,
    build: () => {
      const id = { n: 1 };
      const objects = [
        mk({ type: 'box', name: 'Platte', size: [80, 25, 3], pos: [0, 0, 1.5], round: 5, edgeMode: 'vertical', edgeType: 'round', color: '#2e86ab' }, id),
        mk({ type: 'text', name: 'Text', text: 'NAME', font: 'helvetiker', size: [48, 12, 2], pos: [5, 0, 4], color: '#f2a541' }, id),
        mk({ type: 'cylinder', name: 'Ringloch', hole: true, size: [5, 5, 10], pos: [-32, 0, 1.5], segments: 48 }, id),
      ];
      return { objects, groups: {}, title: 'Namensschild', fixText: 2 };
    },
  },
  {
    key: 'bracket', title: 'Lagerbock', text: 'Winkel mit Lagerbohrung und zwei Befestigungslöchern.', icon: ICON.bracket,
    build: () => {
      const id = { n: 1 };
      const objects = [
        mk({ type: 'box', name: 'Fuß', size: [70, 40, 8], pos: [0, 0, 4] }, id),
        mk({ type: 'box', name: 'Wange', size: [10, 40, 40], pos: [-30, 0, 28] }, id),
        mk({ type: 'wedge', name: 'Rippe', size: [20, 6, 20], pos: [-15, 0, 18] }, id),
        mk({ type: 'cylinder', name: 'Lagerbohrung', hole: true, size: [16, 16, 30], pos: [-30, 0, 34], rot: [0, 90, 0], segments: 64 }, id),
        mk({ type: 'cylinder', name: 'Befestigung 1', hole: true, size: [6.6, 6.6, 20], pos: [20, -10, 4], segments: 48 }, id),
        mk({ type: 'cylinder', name: 'Befestigung 2', hole: true, size: [6.6, 6.6, 20], pos: [20, 10, 4], segments: 48 }, id),
      ];
      return { objects, groups: {}, title: 'Lagerbock' };
    },
  },
];

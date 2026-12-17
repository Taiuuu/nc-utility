import { Activity, Cpu, House, KeyRound, Wrench, Zap, type LucideIcon } from 'lucide-react';

export type NavigationSectionDefinition = {
  id: string;
  path: string;
  label: string;
  icon: LucideIcon;
  status: 'available' | 'soon';
  futureStage: string | null;
  description: string;
};

export const navigationSections = [
  {
    id: 'home',
    path: '/',
    label: 'Inicio',
    icon: House,
    status: 'available',
    futureStage: null,
    description: 'El punto de partida para conocer NC Utility.',
  },
  {
    id: 'monitor',
    path: '/monitor',
    label: 'Monitor',
    icon: Activity,
    status: 'soon',
    futureStage: 'E7',
    description: 'Revisá el rendimiento de tu equipo.',
  },
  {
    id: 'tweaks',
    path: '/tweaks',
    label: 'Tweaks',
    icon: Zap,
    status: 'soon',
    futureStage: 'E8-E9',
    description: 'Optimizá Windows con cambios reversibles.',
  },
  {
    id: 'my-pc',
    path: '/mi-pc',
    label: 'Mi PC',
    icon: Cpu,
    status: 'soon',
    futureStage: 'E11',
    description: 'Consultá la información de tu equipo.',
  },
  {
    id: 'tools',
    path: '/herramientas',
    label: 'Herramientas',
    icon: Wrench,
    status: 'soon',
    futureStage: 'E12',
    description: 'Encontrá utilidades para tu PC.',
  },
  {
    id: 'license',
    path: '/licencia',
    label: 'Licencia',
    icon: KeyRound,
    status: 'soon',
    futureStage: 'E4',
    description: 'Consultá y gestioná tu licencia de NC Utility.',
  },
] as const satisfies readonly NavigationSectionDefinition[];

export type NavigationSection = (typeof navigationSections)[number];

export const homeSection = navigationSections[0];
export const comingSoonSections = navigationSections.filter((section) => section.status === 'soon');

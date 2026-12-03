import { PriorityLevel, RiskCategory } from '../types/aazhisentra';

export function getRiskColorHex(category: RiskCategory): string {
  switch (category) {
    case 'Critical / Red Zone':
      return '#DC2626';
    case 'Very High':
      return '#EA580C';
    case 'High':
      return '#D97706';
    case 'Moderate':
      return '#CA8A04';
    case 'Low':
      return '#14967F';
  }
}

export function getRiskTextClass(category: RiskCategory, _onLight = true): string {
  switch (category) {
    case 'Critical / Red Zone':
      return 'text-red-700';
    case 'Very High':
      return 'text-orange-700';
    case 'High':
      return 'text-amber-700';
    case 'Moderate':
      return 'text-yellow-800';
    case 'Low':
      return 'text-[#0f766e]';
  }
}

export function getPriorityTextClass(level: PriorityLevel, _onLight = true): string {
  switch (level) {
    case 1:
      return 'text-red-700';
    case 2:
      return 'text-orange-700';
    case 3:
      return 'text-amber-700';
    case 4:
      return 'text-[#0f766e]';
  }
}

export function getPriorityBadgeClass(level: PriorityLevel): string {
  switch (level) {
    case 1:
      return 'bg-red-50 text-red-700 border border-red-200';
    case 2:
      return 'bg-orange-50 text-orange-700 border border-orange-200';
    case 3:
      return 'bg-amber-50 text-amber-800 border border-amber-200';
    case 4:
      return 'bg-[#e8f5f1] text-[#0f766e] border border-[#14967f]/25';
  }
}

export function getPriorityShortLabel(level: PriorityLevel): string {
  switch (level) {
    case 1:
      return 'P1 Immediate';
    case 2:
      return 'P2 Urgent';
    case 3:
      return 'P3 Planned';
    case 4:
      return 'P4 Monitor';
  }
}

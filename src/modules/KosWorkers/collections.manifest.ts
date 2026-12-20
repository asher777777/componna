import type { ModuleCollectionManifestItem } from '../../core/contracts/collections';
import { SYSTEM_COLLECTIONS } from '../../core/contracts/collections';

export const COLLECTIONS_MANIFEST: ModuleCollectionManifestItem[] = [
  {
    id: SYSTEM_COLLECTIONS.WORKERS,
    name: 'קטלוג עובדים דיגיטליים (KosWorkers)',
    description: 'חבילות העובדים הדיגיטליים, פרסונות, מסעות לקוח, פרומפטים ומאגרי ידע ציבוריים',
    category: 'workers',
    icon: 'UserCheck',
  },
  {
    id: SYSTEM_COLLECTIONS.WORKER_CONVERSATIONS,
    name: 'שיחות ומשימות עובדים (Worker Conversations)',
    description: 'תיעוד סשנים, שלבי ביצוע ותוצרים של עובדים דיגיטליים ברמת דייר',
    category: 'workers',
    icon: 'MessageSquare',
  },
  {
    id: SYSTEM_COLLECTIONS.WORKER_USER_PROFILES,
    name: 'פרופיל ולמידת משתמש (Worker User Profiles)',
    description: 'זיכרון אישי, שם ומגדר המשתמש, העדפות תקשורת, דפוסי שימוש ותובנות AI ברמת דייר',
    category: 'workers',
    icon: 'Sparkles',
  },
];

/**
 * Types for Tenant WhatsApp Customer Service & Semantic Tree System
 */

export type ServiceTreeCategory =
  | 'marketing'
  | 'sales'
  | 'tech_support'
  | 'customer_service';

export interface ServiceTreeLink {
  label: string;
  url: string;
  type: 'payment' | 'showcase' | 'support' | 'other';
}

export interface ServiceTreeNode {
  id: string;
  category: ServiceTreeCategory;
  parentId: string | null;
  title: string;
  /** Short label shown on WhatsApp interactive button (max ~24 chars recommended) */
  buttonText: string;
  /** Full response sent to user when node is selected or matched */
  replyText: string;
  /** Direct payment or showcase links attached to this node */
  links?: ServiceTreeLink[];
  /** Child node IDs for drill-down navigation */
  childrenIds: string[];
  /** Semantic keywords, synonyms, and user intents for server-side matching */
  semanticKeywords: string[];
  semanticIntents: string[];
  synonyms: string[];
}

export interface ServiceTreeBranch {
  category: ServiceTreeCategory;
  title: string;
  buttonText: string;
  description: string;
  rootNodeId: string;
}

export interface TenantWhatsAppServiceTreeDoc {
  id: string;
  tenantId: string;
  companyName: string;
  isActive: boolean;
  /** Unique keyword assigned to this tenant for guest entry via manager WhatsApp */
  keyword: string;
  /** Ready-to-share wa.me link pointing to the manager's WhatsApp with prefilled keyword */
  waMeLink: string;
  /** Manager phone number used in the wa.me link */
  managerGatewayPhone: string;
  /** Authorized tenant manager phones (trigger Manager Mode when texting the gateway) */
  managerPhones: string[];
  welcomeMessage: string;
  branches: Record<ServiceTreeCategory, ServiceTreeBranch>;
  nodes: Record<string, ServiceTreeNode>;
  createdAt: number;
  updatedAt: number;
}

export const SERVICE_TREE_CATEGORY_META: Record<
  ServiceTreeCategory,
  { label: string; buttonText: string; description: string }
> = {
  marketing: {
    label: 'שיווק ומידע עסקי',
    buttonText: 'אודות ושיווק',
    description: 'חזון, ערכים, יתרונות, מידע על המותג והמלצות',
  },
  sales: {
    label: 'מכירה, מוצרים ותשלום',
    buttonText: 'מוצרים ותשלום',
    description: 'שירותים, חבילות, מחירים וקישורים ישירים לסליקה והצגה',
  },
  tech_support: {
    label: 'סיוע טכני והדרכה',
    buttonText: 'סיוע טכני',
    description: 'מדריכים, פתרון תקלות, חיבורים ושאלות תפעול',
  },
  customer_service: {
    label: 'שירות לקוחות וזמנים',
    buttonText: 'שירות וזמנים',
    description: 'שעות פעילות, כתובת, יצירת קשר ומענה לנציג',
  },
};

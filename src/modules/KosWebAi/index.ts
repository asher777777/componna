/**
 * Page Builder Module (Kosun Web (קושאן וואב))
 * 10-Layer Anatomy Compliant & Zero Cross-Module Direct Imports
 */

export * from './config';
export * from './types';
export * from './context/PageBuilderContext';
export * from './hooks';
export * from './prompts';
export * from './api/functionsApi';
export * from './routes/PageBuilderRoutes';
export * from './blueprints/pageBlueprints';
export * from './registry/sectionRegistry';
export * from './generators';
export * from './services/pageBuilderFirestore';
export * from './services/yonyHomePageGenerator';

// Main Components
export * from './PageBuilder';
export * from './PageBuilderEditor';
export * from './PageBuilderRenderer';
export * from './PageBuilderStandaloneView';

// Sub Components & Modals
export * from './components/PublicPageView';
export * from './components/KesherCheckoutModal';
export * from './components/AiLivePageBuilderModal';
export * from './components/ContinuousMarketingIdeasDrawer';
export * from './components/PageBlueprintsModal';
export * from './components/PagesDashboardTab';
export * from './components/UrlShortenerModal';
export * from './components/PublishPageModal';
export * from './components/GeoSeoDrawer';
export * from './components/KosWebAiHostBridge';
export * from './components/KosWebAiFrontDock';
export * from './components/CookieConsentBanner';
export * from './components/GoogleAnalyticsConsoleHub';
export * from './components/KoswebQuickPageModelModal';
export * from './components/CustomHtmlLandingView';
export * from './components/FlyerToHtmlLandingModal';

import { registerCapabilityUI } from '../../core/bridge/CapabilitySlot';
import { KoswebQuickPageModelModal } from './components/KoswebQuickPageModelModal';

registerCapabilityUI('kosweb-quick-page-model', KoswebQuickPageModelModal);

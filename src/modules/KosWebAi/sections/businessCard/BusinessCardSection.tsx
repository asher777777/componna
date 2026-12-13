import React, { useState, useEffect } from 'react';
import { clsx } from 'clsx';
import {
  Phone,
  Mail,
  MapPin,
  Globe,
  MessageCircle,
  Send,
  Sparkles,
  Heart,
  Shield,
  Sun,
  Crosshair,
  Activity,
} from 'lucide-react';
import { BusinessCardSectionConfig } from '../../types/sectionConfigs';
import { GlobalPageSettings } from '../../types/pageBuilder.types';
import { useHostCapabilities } from '../../../../core/bridge/HostCapabilitiesContext';
import { BrandDnaContract } from '../../../../core/contracts';
import { resolveLiveBrandDna } from '../../services/brandSectionHydrator';
import { resolveSafeMediaUrl } from '../../../KosCloudStore/utils/mediaUrlSanitizer';
import {
  resolveSectionTheme,
  getTitleScaleClass,
  getTitleWeightClass,
  getDescScaleClass,
  getButtonShapeClass,
  ensureReadableTextColor,
} from '../../styles';

export interface BusinessCardSectionProps {
  config: BusinessCardSectionConfig;
  globalSettings?: GlobalPageSettings;
}

const cleanColor = (color?: string): string | undefined => {
  if (!color) return undefined;
  const trimmed = color.trim();
  if (!trimmed || trimmed.toLowerCase() === 'transparent') return undefined;
  return trimmed;
};

const normalizeExternalUrl = (url?: string): string => {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^(https?:|mailto:|tel:|#)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

const normalizeWhatsappUrl = (raw?: string): string => {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  const intl = digits.startsWith('0') ? `972${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}`;
};

const SocialBrandIcon: React.FC<{
  platform: 'facebook' | 'instagram' | 'linkedin' | 'youtube' | 'tiktok' | 'telegram';
  className?: string;
}> = ({ platform, className = 'w-5 h-5' }) => {
  switch (platform) {
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.6V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1V11H7.7v3h2.6v8h3.2z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5C4.14 3.5 3.25 4.39 3.25 5.5C3.25 6.6 4.14 7.5 5.25 7.5C6.35 7.5 7.25 6.6 7.25 5.5C7.25 4.39 6.35 3.5 5.25 3.5ZM20.44 13.02C20.44 9.88 18.76 8.22 16.16 8.22C14.38 8.22 13.48 9.2 13.02 9.93V8.5H9.65C9.7 9.48 9.65 19.5 9.65 19.5H13.02V13.36C13.02 13.02 13.05 12.68 13.15 12.44C13.42 11.77 14.03 11.08 15.07 11.08C16.41 11.08 17.06 12.1 17.06 13.59V19.5H20.44V13.02Z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M21.58 7.19a2.75 2.75 0 0 0-1.94-1.95C17.93 4.78 12 4.78 12 4.78s-5.93 0-7.64.46A2.75 2.75 0 0 0 2.42 7.19 28.7 28.7 0 0 0 2 12a28.7 28.7 0 0 0 .42 4.81 2.75 2.75 0 0 0 1.94 1.95c1.71.46 7.64.46 7.64.46s5.93 0 7.64-.46a2.75 2.75 0 0 0 1.94-1.95A28.7 28.7 0 0 0 22 12a28.7 28.7 0 0 0-.42-4.81ZM10 15.1V8.9l5.2 3.1L10 15.1Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.77a8.18 8.18 0 0 0 4.78 1.52V6.84a4.86 4.86 0 0 1-1.01-.15Z" />
        </svg>
      );
    case 'telegram':
      return <Send className={className} aria-hidden="true" />;
  }
};

export const BusinessCardSection: React.FC<BusinessCardSectionProps> = ({
  config,
  globalSettings,
}) => {
  const { getCapability } = useHostCapabilities();
  const rawBrandDna = getCapability<BrandDnaContract>('brand-dna')?.getBrandDna() || null;
  const brandDna = resolveLiveBrandDna(rawBrandDna);

  const {
    anchorId = 'business-card',
    layout = 'auto',
    objectScale = 'normal',
    buttonShape = 'auto',
    useBrandIdentity = true,
    useBrandColors = true,
    logoUrl,
    title,
    slogan,
    showTitleWhenLogoPresent = false,
    badge,
    description,
    phone,
    whatsapp,
    email,
    address,
    website,
    socialLinks,
    showContactLabels = false,
    backgroundColor = 'transparent',
    cardBackgroundColor,
    titleColor,
    subtitleColor,
    descriptionColor,
    accentColor,
  } = config;

  const { styleKey, tokens, resolvedColors, effectiveButtonShape } = resolveSectionTheme(
    {
      layout,
      useBrandColors,
      backgroundColor,
      titleColor,
      descriptionColor,
      accentColor,
      buttonShape,
    },
    brandDna
  );

  // Hydrate identity from BrandDNA / GlobalSettings when enabled
  const rawLogo =
    (logoUrl && logoUrl.trim()) ||
    (useBrandIdentity
      ? globalSettings?.siteLogoUrl || brandDna?.identity?.logoUrl || ''
      : '');
  const safeLogoUrl = rawLogo ? resolveSafeMediaUrl(rawLogo) : '';

  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => {
    setLogoFailed(false);
  }, [safeLogoUrl]);

  const hasLogo = Boolean(safeLogoUrl && !logoFailed);

  const effectiveTitle =
    (title && title.trim()) ||
    (useBrandIdentity
      ? globalSettings?.companyName ||
        globalSettings?.siteTitle ||
        brandDna?.identity?.companyName ||
        'העסק שלך'
      : 'העסק שלך');

  const effectiveSlogan =
    (slogan && slogan.trim()) ||
    (useBrandIdentity
      ? globalSettings?.slogan || brandDna?.identity?.slogan || ''
      : '');

  const effectiveDescription =
    (description && description.trim()) ||
    (useBrandIdentity
      ? brandDna?.identity?.organizationPurpose ||
        brandDna?.audience?.mainUvp ||
        brandDna?.brandSummaryParagraph ||
        'פתרונות מקצועיים ומותאמים אישית לצמיחה וליווי עסקי.'
      : '');

  // Contact fallbacks
  const effectivePhone =
    (phone && phone.trim()) ||
    (useBrandIdentity
      ? globalSettings?.contactPhone ||
        globalSettings?.floatingContactWidget?.phone ||
        brandDna?.trust?.contactPhone ||
        ''
      : '');

  const effectiveWhatsapp =
    (whatsapp && whatsapp.trim()) ||
    (useBrandIdentity
      ? globalSettings?.contactWhatsApp ||
        globalSettings?.floatingContactWidget?.whatsapp ||
        brandDna?.trust?.whatsappSupportNumber ||
        ''
      : '');

  const effectiveEmail =
    (email && email.trim()) ||
    (useBrandIdentity
      ? globalSettings?.contactEmail ||
        globalSettings?.floatingContactWidget?.email ||
        brandDna?.trust?.contactEmail ||
        ''
      : '');

  const effectiveAddress =
    (address && address.trim()) ||
    (useBrandIdentity
      ? globalSettings?.address ||
        globalSettings?.floatingContactWidget?.address ||
        brandDna?.trust?.officeAddress ||
        ''
      : '');

  const effectiveWebsite = (website && website.trim()) || socialLinks?.website?.trim() || '';

  // Social links fallbacks
  const globalSocial = globalSettings?.floatingContactWidget?.socialLinks;
  const effectiveSocial = {
    facebook: socialLinks?.facebook?.trim() || (useBrandIdentity ? globalSocial?.facebook || '' : ''),
    instagram: socialLinks?.instagram?.trim() || (useBrandIdentity ? globalSocial?.instagram || '' : ''),
    linkedin: socialLinks?.linkedin?.trim() || (useBrandIdentity ? globalSocial?.linkedin || '' : ''),
    youtube: socialLinks?.youtube?.trim() || (useBrandIdentity ? globalSocial?.youtube || '' : ''),
    tiktok: socialLinks?.tiktok?.trim() || (useBrandIdentity ? globalSocial?.tiktok || '' : ''),
    telegram: socialLinks?.telegram?.trim() || (useBrandIdentity ? globalSocial?.telegram || '' : ''),
  };

  const contactItems = [
    effectivePhone && {
      key: 'phone',
      label: 'חייגו אלינו',
      href: `tel:${effectivePhone.replace(/[^\d+]/g, '')}`,
      icon: Phone,
      external: false,
    },
    effectiveWhatsapp && {
      key: 'whatsapp',
      label: 'וואטסאפ',
      href: normalizeWhatsappUrl(effectiveWhatsapp),
      icon: MessageCircle,
      external: true,
    },
    effectiveEmail && {
      key: 'email',
      label: 'אימייל',
      href: `mailto:${effectiveEmail}`,
      icon: Mail,
      external: false,
    },
    effectiveAddress && {
      key: 'address',
      label: 'ניווט',
      href: `https://waze.com/ul?q=${encodeURIComponent(effectiveAddress)}`,
      icon: MapPin,
      external: true,
    },
    effectiveWebsite && {
      key: 'website',
      label: 'אתר',
      href: normalizeExternalUrl(effectiveWebsite),
      icon: Globe,
      external: true,
    },
  ].filter(Boolean) as Array<{
    key: string;
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    external: boolean;
  }>;

  const socialItems = (
    [
      { key: 'instagram', label: 'Instagram', url: effectiveSocial.instagram },
      { key: 'facebook', label: 'Facebook', url: effectiveSocial.facebook },
      { key: 'linkedin', label: 'LinkedIn', url: effectiveSocial.linkedin },
      { key: 'tiktok', label: 'TikTok', url: effectiveSocial.tiktok },
      { key: 'youtube', label: 'YouTube', url: effectiveSocial.youtube },
      { key: 'telegram', label: 'Telegram', url: effectiveSocial.telegram },
    ] as const
  ).filter((item) => Boolean(item.url));

  // Sizing & shape classes
  const cardWidthClass =
    objectScale === 'compact'
      ? 'max-w-md p-6 sm:p-8'
      : objectScale === 'large'
        ? 'max-w-2xl p-8 sm:p-12'
        : objectScale === 'massive'
          ? 'max-w-3xl p-10 sm:p-14'
          : 'max-w-xl p-7 sm:p-10';

  const titleScaleClass = getTitleScaleClass(
    undefined,
    objectScale,
    'text-2xl sm:text-3xl md:text-4xl'
  );
  const titleWeightClass = getTitleWeightClass(undefined, tokens.typography.defaultTitleWeight);
  const descScaleClass = getDescScaleClass(undefined, objectScale, 'text-sm sm:text-base max-w-lg');
  const iconButtonShapeClass = getButtonShapeClass(
    effectiveButtonShape,
    tokens.button.defaultShapeRadius
  );

  const customSectionBg = cleanColor(resolvedColors.backgroundColor);
  const customCardBg = cleanColor(cardBackgroundColor);

  const cardTitleColor = customCardBg
    ? ensureReadableTextColor(
        resolvedColors.titleColor,
        customCardBg,
        3.5,
        '#ffffff',
        '#0f172a',
        true
      )
    : resolvedColors.titleColor;

  const cardDescColor = customCardBg
    ? ensureReadableTextColor(
        resolvedColors.descriptionColor,
        customCardBg,
        4.5,
        '#e2e8f0',
        '#334155',
        true
      )
    : resolvedColors.descriptionColor;

  const cardSubtitleColor = cleanColor(subtitleColor) || resolvedColors.subtitleColor;

  const renderBadgeIcon = () => {
    switch (tokens.badge.iconType) {
      case 'heart':
        return <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-400/40" />;
      case 'shield':
        return <Shield className="w-3.5 h-3.5" />;
      case 'sun':
        return <Sun className="w-3.5 h-3.5 text-amber-500" />;
      case 'crosshair':
        return <Crosshair className="w-3.5 h-3.5" />;
      case 'activity':
        return <Activity className="w-3.5 h-3.5 text-cyan-500" />;
      default:
        return <Sparkles className="w-3.5 h-3.5" />;
    }
  };

  const accentBorderStyle =
    styleKey === 'sharp'
      ? 'rounded-none border-2 border-slate-900 dark:border-white shadow-[6px_6px_0px_0px_rgba(99,102,241,0.85)]'
      : tokens.textCardRadiusClass;

  return (
    <section
      id={anchorId}
      dir="rtl"
      className={clsx(
        'relative w-full py-10 md:py-16 px-4 sm:px-6 lg:px-8 font-sans overflow-hidden',
        !customSectionBg && tokens.sectionClass
      )}
      style={customSectionBg ? { backgroundColor: customSectionBg } : undefined}
    >
      <div className="mx-auto w-full flex justify-center">
        <article
          className={clsx(
            'w-full flex flex-col items-center text-center transition-all duration-300 backdrop-blur-md',
            cardWidthClass,
            accentBorderStyle,
            !customCardBg && tokens.cardClass
          )}
          style={customCardBg ? { backgroundColor: customCardBg } : undefined}
        >
          {/* Optional Top Badge */}
          {badge && badge.trim() && (
            <div className={clsx('mb-5', tokens.badge.className)}>
              {renderBadgeIcon()}
              <span>{badge}</span>
            </div>
          )}

          {/* Top: Logo if present, otherwise Title & Slogan */}
          {hasLogo && (
            <img
              src={safeLogoUrl}
              alt={effectiveTitle}
              onError={() => setLogoFailed(true)}
              className={clsx(
                'max-h-20 sm:max-h-24 w-auto max-w-[220px] object-contain mx-auto',
                showTitleWhenLogoPresent ? 'mb-5' : 'mb-6'
              )}
              loading="lazy"
            />
          )}

          {(!hasLogo || showTitleWhenLogoPresent) && (
            <hgroup className="flex flex-col items-center gap-2 mb-5">
              <h2
                className={clsx(
                  tokens.typography.titleClass,
                  titleScaleClass,
                  titleWeightClass
                )}
                style={cardTitleColor ? { color: cardTitleColor } : undefined}
              >
                {effectiveTitle}
              </h2>
              {effectiveSlogan && (
                <p
                  className={clsx(
                    tokens.typography.subtitleClass,
                    tokens.typography.defaultSubtitleScale
                  )}
                  style={cardSubtitleColor ? { color: cardSubtitleColor } : undefined}
                >
                  {effectiveSlogan}
                </p>
              )}
            </hgroup>
          )}

          {/* Short text about services */}
          {effectiveDescription && (
            <p
              className={clsx(
                tokens.typography.descClass,
                descScaleClass,
                'mx-auto mb-7 whitespace-pre-line'
              )}
              style={cardDescColor ? { color: cardDescColor } : undefined}
            >
              {effectiveDescription}
            </p>
          )}

          {/* Footer: Contact & Social Media Icons */}
          {(contactItems.length > 0 || socialItems.length > 0) && (
            <footer className="w-full pt-5 border-t border-slate-200/60 dark:border-slate-800/70 flex flex-col items-center gap-4">
              {contactItems.length > 0 && (
                <nav
                  aria-label="ערוצי התקשרות"
                  className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3"
                >
                  {contactItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <a
                        key={item.key}
                        href={item.href}
                        target={item.external ? '_blank' : undefined}
                        rel={item.external ? 'noopener noreferrer' : undefined}
                        aria-label={item.label}
                        title={item.label}
                        className={clsx(
                          'inline-flex items-center justify-center gap-2 transition-all duration-200',
                          showContactLabels ? 'px-4 py-2.5 text-xs sm:text-sm font-bold' : 'w-11 h-11',
                          iconButtonShapeClass,
                          tokens.button.primaryClass
                        )}
                        style={
                          resolvedColors.primaryButtonColor
                            ? {
                                backgroundColor: resolvedColors.primaryButtonColor,
                                color: resolvedColors.primaryButtonTextColor || '#ffffff',
                              }
                            : undefined
                        }
                      >
                        <Icon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                        {showContactLabels && <span>{item.label}</span>}
                      </a>
                    );
                  })}
                </nav>
              )}

              {socialItems.length > 0 && (
                <nav
                  aria-label="עמודים ברשתות החברתיות"
                  className="flex flex-wrap items-center justify-center gap-2"
                >
                  {socialItems.map((social) => (
                    <a
                      key={social.key}
                      href={normalizeExternalUrl(social.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={social.label}
                      title={social.label}
                      className={clsx(
                        'w-10 h-10 inline-flex items-center justify-center transition-all duration-200 hover:scale-105',
                        iconButtonShapeClass,
                        tokens.button.secondaryClass
                      )}
                      style={
                        resolvedColors.accentColor
                          ? { borderColor: `${resolvedColors.accentColor}40` }
                          : undefined
                      }
                    >
                      <SocialBrandIcon platform={social.key} className="w-4 h-4 sm:w-5 sm:h-5" />
                    </a>
                  ))}
                </nav>
              )}
            </footer>
          )}
        </article>
      </div>
    </section>
  );
};

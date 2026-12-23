import type { Locale } from '@/i18n/types';

export interface XpubCopy {
  offlineBanner: string;
  backToWizard: string;
  title: string;
  subtitle: string;
  walletSeparationTitle: string;
  walletSeparationBody: string;
  tabCreate: string;
  tabExtract: string;
  wordCountLabel: string;
  words12: string;
  words24: string;
  generateCta: string;
  generatingCta: string;
  mnemonicCardTitle: string;
  mnemonicCardHint: string;
  showPhrase: string;
  hidePhrase: string;
  noCopyNotice: string;
  backupConfirmCheckbox: string;
  extractLabel: string;
  extractPlaceholder: string;
  extractHint: string;
  extractCta: string;
  extractingCta: string;
  passphraseDisclosure: string;
  xpubOutputTitle: string;
  xpubOnlyBadge: string;
  copyXpub: string;
  copiedXpub: string;
  copyLockedHint: string;
  backendWarningTitle: string;
  backendWarningBody: string;
  backendUseLabel: string;
  backendAvoidLabel: string;
  previewTitle: string;
  previewSubtitle: string;
  colIndex: string;
  colPath: string;
  colAddress: string;
  colRole: string;
  roleIndex0: string;
  roleDeposit: string;
  wipeTitle: string;
  wipeDesc: string;
  memoryDisclosureTitle: string;
  memoryDisclosureBody: string;
  clearClipboardCheckbox: string;
  wipeButton: string;
  wipedBanner: string;
}

export const XPUB_COPY: Record<Locale, XpubCopy> = {
  en: {
    offlineBanner:
      '100% Offline Isolated Tool — Runs inside a dedicated offline Web Worker with zero network requests, zero storage, and zero xprv export.',
    backToWizard: 'Back to Sweeper Wizard',
    title: 'Offline Receiving Wallet & xpub Generator',
    subtitle:
      'Generate a fresh BIP-39 receiving HD wallet or extract the Change-level xpub (m/44\'/60\'/0\'/0) from an existing phrase so your backend can derive deposit addresses safely without holding private keys.',
    walletSeparationTitle: 'Receiving Wallet Only — Never Your Cold Treasury',
    walletSeparationBody:
      'Use this tool exclusively for a dedicated receiving/deposit HD wallet. Never enter your cold hardware treasury seed phrase into any web browser.',
    tabCreate: 'Create New Wallet',
    tabExtract: 'Extract from Existing Phrase',
    wordCountLabel: 'Recovery Phrase Length',
    words12: '12 Words (128-bit)',
    words24: '24 Words (256-bit)',
    generateCta: 'Generate New Receiving Wallet',
    generatingCta: 'Generating offline...',
    mnemonicCardTitle: 'Generated BIP-39 Recovery Phrase (Write Down Offline)',
    mnemonicCardHint:
      'Masked by default for shoulder-surfing protection. Reveal only in private and write every word on paper or steel.',
    showPhrase: 'Reveal',
    hidePhrase: 'Mask',
    noCopyNotice:
      'Clipboard copy is intentionally disabled for the recovery phrase to prevent clipboard exfiltration.',
    backupConfirmCheckbox:
      'I have written down this recovery phrase offline on paper/metal and verified every word (unlocks Copy xpub).',
    extractLabel: 'Existing Receiving Wallet Mnemonic (12–24 English BIP-39 words)',
    extractPlaceholder: 'Enter or paste your 12 or 24 BIP-39 words separated by spaces...',
    extractHint:
      'Masked by default. Cleared from UI memory automatically as soon as your Change-level xpub is extracted.',
    extractCta: 'Extract Change-Level xpub',
    extractingCta: 'Extracting offline...',
    passphraseDisclosure:
      'Standard BIP-39 derivation with empty passphrase ("") — matches One-Click Sweeper exactly.',
    xpubOutputTitle: 'Change-Level Public Extended Key (m/44\'/60\'/0\'/0)',
    xpubOnlyBadge: 'Public xpub only · Never xprv',
    copyXpub: 'Copy xpub',
    copiedXpub: 'Copied xpub',
    copyLockedHint: 'Confirm offline backup of your recovery phrase above to unlock Copy xpub.',
    backendWarningTitle: 'Critical Backend Derivation Rule — Do Not Double-Derive',
    backendWarningBody:
      'This xpub is already exported at Change level (m/44\'/60\'/0\'/0). Your backend must derive each deposit address directly with child index i, then verify addresses #0–#4 match the table below before going live.',
    backendUseLabel: 'Use:',
    backendAvoidLabel: 'Do NOT use:',
    previewTitle: 'Verification Preview Addresses (#0 – #4)',
    previewSubtitle:
      'Derived offline inside the worker. Confirm your backend generates these exact checksummed 0x addresses from the xpub above.',
    colIndex: '#',
    colPath: 'Derivation Path',
    colAddress: 'Derived EVM Address',
    colRole: 'Recommended Usage',
    roleIndex0: 'Reserve for Gas Funder (index0 mode) or leave unused',
    roleDeposit: 'Sample customer invoice deposit address',
    wipeTitle: 'End-of-Session Memory Hygiene',
    wipeDesc:
      'Overwrites worker Uint8Array buffers with zeros (fill(0)), clears volatile React state, and terminates the offline Web Worker.',
    memoryDisclosureTitle: 'Honest Browser Memory Disclosure',
    memoryDisclosureBody:
      'While all binary Uint8Array seed and key buffers are deterministically zeroed with fill(0), JavaScript strings displayed in the browser rely on the JS engine garbage collector. For maximum safety, turn on Airplane Mode while generating phrases and close this browser tab after wiping.',
    clearClipboardCheckbox: 'Also clear active clipboard on wipe',
    wipeButton: 'Wipe Memory & Reset',
    wipedBanner:
      'Volatile state cleared, offline Web Worker terminated, and session reset cleanly.',
  },
  ar: {
    offlineBanner:
      'أداة معزولة 100% دون إنترنت — تعمل داخل Web Worker مخصص دون أي طلبات شبكة، ودون تخزين، ودون تصدير xprv أبداً.',
    backToWizard: 'العودة لمعالج السحب',
    title: 'مولّد ومستخرج xpub لمحفظة الاستقبال (دون إنترنت)',
    subtitle:
      'أنشئ محفظة استقبال هرمية (BIP-39) جديدة أو استخرج المفتاح العام الممتد xpub على مستوى التغيير (m/44\'/60\'/0\'/0) من عبارة موجودة ليتمكن خادمك من توليد عناوين إيداع بأمان دون امتلاك أي مفاتيح خاصة.',
    walletSeparationTitle: 'لمحفظة الاستقبال فقط — لا تستخدمها للخزينة الباردة',
    walletSeparationBody:
      'استخدم هذه الأداة حصراً لمحفظة إيداعات/استقبال مخصصة. لا تُدخل أبداً عبارة استرداد محفظتك الباردة (Hardware Wallet) في أي متصفح.',
    tabCreate: 'إنشاء محفظة جديدة',
    tabExtract: 'استخراج xpub من عبارة موجودة',
    wordCountLabel: 'طول عبارة الاسترداد',
    words12: '12 كلمة (128 بت)',
    words24: '24 كلمة (256 بت)',
    generateCta: 'توليد محفظة استقبال جديدة',
    generatingCta: 'جارٍ التوليد محلياً...',
    mnemonicCardTitle: 'عبارة الاسترداد المولّدة BIP-39 (اكتبها ورقياً دون إنترنت)',
    mnemonicCardHint:
      'مخفية افتراضياً للحماية من التطفل البصري. اكشفها في مكان خاص فقط واكتب كل كلمة على ورق أو لوح معدني.',
    showPhrase: 'إظهار',
    hidePhrase: 'إخفاء',
    noCopyNotice:
      'تم تعطيل نسخ عبارة الاسترداد إلى الحافظة عمداً لمنع تسربها عبر الحافظة.',
    backupConfirmCheckbox:
      'لقد كتبت عبارة الاسترداد هذه خارج الإنترنت على ورق أو معدن وتحققت من جميع كلماتها (يفتح زر نسخ xpub).',
    extractLabel: 'عبارة استرداد محفظة الاستقبال (12 إلى 24 كلمة BIP-39 إنجليزية)',
    extractPlaceholder: 'أدخل أو الصق 12 أو 24 كلمة BIP-39 مفصولة بمسافات...',
    extractHint:
      'مخفية افتراضياً وتُمسح تلقائياً من ذاكرة الواجهة فور استخراج المفتاح العام xpub.',
    extractCta: 'استخراج xpub على مستوى التغيير',
    extractingCta: 'جارٍ الاستخراج محلياً...',
    passphraseDisclosure:
      'اشتقاق BIP-39 قياسي بعبارة مرور فارغة ("") — مطابق تماماً لمعالج One-Click Sweeper.',
    xpubOutputTitle: 'المفتاح العام الممتد على مستوى التغيير (m/44\'/60\'/0\'/0)',
    xpubOnlyBadge: 'مفتاح عام xpub فقط · لا يُصدَّر xprv أبداً',
    copyXpub: 'نسخ xpub',
    copiedXpub: 'تم نسخ xpub',
    copyLockedHint: 'أكّد حفظ عبارة الاسترداد خارج الإنترنت أعلاه لفتح زر نسخ xpub.',
    backendWarningTitle: 'تنبيه حرج لربط الخادم (Backend) — لا تقم بالاشتقاق المزدوج',
    backendWarningBody:
      'تم تصدير هذا الـ xpub مسبقاً على مستوى التغيير (m/44\'/60\'/0\'/0). يجب أن يشتق خادمك كل عنوان إيداع مباشرة عبر الفهرس i، والتحقق من تطابق العناوين #0–#4 مع الجدول أدناه قبل التشغيل الفعلي.',
    backendUseLabel: 'استخدم:',
    backendAvoidLabel: 'لا تستخدم:',
    previewTitle: 'عناوين التحقق المشتقة (#0 – #4)',
    previewSubtitle:
      'مشتقة محلياً داخل الـ Worker. تأكد أن خادمك يولّد نفس عناوين 0x المطابقة تماماً من الـ xpub أعلاه.',
    colIndex: '#',
    colPath: 'مسار الاشتقاق',
    colAddress: 'عنوان EVM المشتق',
    colRole: 'الاستخدام الموصى به',
    roleIndex0: 'يُفضَّل حجزه لمموّل الغاز (وضع index0) أو تركه غير مستخدم',
    roleDeposit: 'نموذج عنوان إيداع فاتورة عميل',
    wipeTitle: 'تنظيف الذاكرة وإنهاء الجلسة',
    wipeDesc:
      'يقوم بتصفير مخازن Uint8Array داخل الـ Worker بالأصفار (fill(0))، ومسح حالة الواجهة المؤقتة، وإنهاء الـ Web Worker فوراً.',
    memoryDisclosureTitle: 'إفصاح شفاف حول ذاكرة المتصفح',
    memoryDisclosureBody:
      'بينما يتم تصفير جميع مخازن Uint8Array الثنائية بشكل حتمي عبر fill(0)، تعتمد النصوص المعروضة في JavaScript على جامع القمامة (GC) في محرك المتصفح. لأعلى مستوى أمان، يُنصح بتفعيل وضع الطيران أثناء التوليد وإغلاق تبويب المتصفح بعد المسح.',
    clearClipboardCheckbox: 'مسح الحافظة النشطة أيضاً عند التصفير',
    wipeButton: 'مسح الذاكرة وإعادة التعيين',
    wipedBanner:
      'تم مسح الحالة المؤقتة وإنهاء الـ Web Worker المعزول وإعادة تعيين الجلسة بنجاح.',
  },
};

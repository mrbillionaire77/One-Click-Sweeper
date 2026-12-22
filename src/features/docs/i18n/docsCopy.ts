import type { Locale } from '@/i18n/types';

export interface DocsCopy {
  demoBanner: string;
  backToWizard: string;
  overviewNav: string;
  lessonsHeading: string;
  overviewTitle: string;
  overviewSubtitle: string;
  startLesson1: string;
  nextLesson: string;
  prevLesson: string;
  openWizardTestnet: string;
  testnetCtaNote: string;
  lessons: Array<{
    num: string;
    route: '/docs/setup/1' | '/docs/setup/2' | '/docs/setup/3' | '/docs/setup/4';
    shortTitle: string;
    summary: string;
  }>;
  lesson1: {
    title: string;
    intro: string;
    separationTitle: string;
    separationBody: string;
    explorerTitle: string;
    selectIndexLabel: string;
    derivedPathLabel: string;
    derivedAddressLabel: string;
    roleLabel: string;
  };
  lesson2: {
    title: string;
    intro: string;
    calculatorTitle: string;
    networkLabel: string;
    existingGasLabel: string;
    requiredGasLabel: string;
    exactTopUpLabel: string;
    savedNotice: string;
    funderGuardTitle: string;
    funderGuardBody: string;
  };
  lesson3: {
    title: string;
    intro: string;
    simulatorTitle: string;
    minUsdLabel: string;
    maxGasRatioLabel: string;
    estGasUsdLabel: string;
    eligibleLabel: string;
    filteredLabel: string;
    funderProtectedLabel: string;
  };
  lesson4: {
    title: string;
    intro: string;
    stepperTitle: string;
    cexWarningTitle: string;
    cexWarningBody: string;
    devtoolsTitle: string;
    devtoolsSteps: string[];
  };
}

export const DOCS_COPY: Record<Locale, DocsCopy> = {
  en: {
    demoBanner:
      'Interactive Guide Mode — Powered exclusively by static demo examples. Zero connection to your wallet or Web Worker.',
    backToWizard: 'Back to Sweeper Wizard',
    overviewNav: 'Guide Overview',
    lessonsHeading: '4-Step Walkthrough',
    overviewTitle: 'How EVM HD Wallet Sweeping Works',
    overviewSubtitle:
      'Learn how BIP-44 deposit addresses, automated gas delta top-ups, dust protection, and zero-secret resumable sweeping keep your treasury safe.',
    startLesson1: 'Start Lesson 1',
    nextLesson: 'Next Lesson',
    prevLesson: 'Previous Lesson',
    openWizardTestnet: 'Open Sweeper Wizard (Select Testnet)',
    testnetCtaNote:
      'Opens the main Sweeper Wizard (defaults to Mainnet). To rehearse safely, switch Environment to Testnet (Base Sepolia or BSC Testnet) in Step 1 and use a separate throwaway test wallet with free faucet tokens.',
    lessons: [
      {
        num: '01',
        route: '/docs/setup/1',
        shortTitle: 'HD Wallets & Derivation',
        summary: 'How m/44\'/60\'/0\'/0/i creates deposit addresses and why cold treasury stays separate.',
      },
      {
        num: '02',
        route: '/docs/setup/2',
        shortTitle: 'Gas Funding & L2 Fees',
        summary: 'Checking existing sub-address gas first, L1 data buffers, and the Index 0 funder guard.',
      },
      {
        num: '03',
        route: '/docs/setup/3',
        shortTitle: 'Dust & Negative-ROI Guards',
        summary: 'Using MIN_SWEEP_USD, MAX_GWEI, and the 5% gas-to-balance ratio to stop wasteful sweeps.',
      },
      {
        num: '04',
        route: '/docs/setup/4',
        shortTitle: 'Safe Resumable Sweeping & Wipe',
        summary: 'Zero-secret recovery checkpoints, DevTools network audits, and Uint8Array memory zeroing.',
      },
    ],
    lesson1: {
      title: '01. HD Wallets, xpub & Derivation Paths',
      intro:
        'A Hierarchical Deterministic (HD) wallet derives thousands of unique EVM deposit addresses from one BIP-39 recovery phrase along the standard Ethereum path m/44\'/60\'/0\'/0/i. Merchants export only the public xpub to their backend so every customer gets a fresh deposit address without exposing private keys on a server. For 50–200 address batches, paste a free personal HTTPS RPC (e.g., Alchemy, QuickNode, or Ankr) in Step 1 to avoid public RPC 429 rate limits.',
      separationTitle: 'Golden Rule: Receiving Wallet vs. Cold Treasury',
      separationBody:
        'Never enter the seed phrase of your cold hardware treasury into any web app. Only load your dedicated receiving/deposit HD mnemonic temporarily during a sweep, and paste your hardware wallet or Safe multisig public 0x address as the destination Treasury.',
      explorerTitle: 'Interactive Derivation Path Explorer (Static Demo)',
      selectIndexLabel: 'Inspect Derived Index',
      derivedPathLabel: 'Derivation Path',
      derivedAddressLabel: 'Derived Public Address',
      roleLabel: 'Example Role',
    },
    lesson2: {
      title: '02. Native Gas Funding & L2 Fee Mechanics',
      intro:
        'When a customer sends USDT or USDC to a fresh sub-address, that sub-address holds 0 native BNB or ETH—so it cannot pay the network fee required to transfer those tokens out. One-Click Sweeper inspects each sub-address\'s existing native balance first and tops up only the exact missing delta.',
      calculatorTitle: 'Interactive Gas Delta Calculator (Static Demo)',
      networkLabel: 'Select EVM Chain',
      existingGasLabel: 'Existing Native Gas on Sub-Address',
      requiredGasLabel: 'Required Sweep Fee (incl. L2 buffer)',
      exactTopUpLabel: 'Exact Top-Up Delta Sent by Funder',
      savedNotice: 'Sub-address already has sufficient gas — 0 top-up transaction needed!',
      funderGuardTitle: 'Index 0 Gas-Funder Guard & Pre-Flight Gate',
      funderGuardBody:
        'When Index 0 acts as your gas funder, One-Click Sweeper never self-funds Index 0 and excludes Index 0 from native sweeps so gas needed for other sub-addresses is never drained. Step 3 also verifies live funderBalance >= totalGasTopUps + funderOwnGasFees before unlocking execution.',
    },
    lesson3: {
      title: '03. Dust Protection & Negative-ROI Guards',
      intro:
        'Sweeping a $1.85 deposit when gas fees spike can cost more in network fees than the tokens are worth. Adjust the live demo sliders below to see how MIN_SWEEP_USD and the Gas-to-Balance Ratio guard protect your margin automatically.',
      simulatorTitle: 'Interactive Dust Filter Simulator (Static Demo)',
      minUsdLabel: 'Min Sweep Threshold (USD)',
      maxGasRatioLabel: 'Max Gas Ratio (%)',
      estGasUsdLabel: 'Simulated Sweep Gas Cost (USD)',
      eligibleLabel: 'Sweepable',
      filteredLabel: 'Filtered (Dust / High Fee)',
      funderProtectedLabel: 'Index 0 Funder',
    },
    lesson4: {
      title: '04. Resumable State Machine & Memory Hygiene',
      intro:
        'Network drops happen—especially on mobile. One-Click Sweeper tracks each address through PENDING_GAS → GAS_SENT → SWEEP_SENT → DONE and saves strictly public metadata (index, address, status, txHash) to localStorage and exportable JSON. Seeds and keys are never saved.',
      stepperTitle: 'Interactive Interrupted Sweep & Recovery Stepper',
      cexWarningTitle: 'Never Sweep Directly to Centralized Exchange (CEX) Deposit Addresses',
      cexWarningBody:
        'Always consolidate into a self-custodial cold wallet (hardware wallet or Safe multisig) first. Sweeping dozens of sub-addresses directly into a CEX deposit address can trigger automated AML/compliance freezes, miss memo/contract-deposit rules, or cause support delays. Consolidate to your own cold treasury first, then deposit to an exchange in one clean transaction if needed.',
      devtoolsTitle: 'Verify Zero Secret Exfiltration in Browser DevTools',
      devtoolsSteps: [
        'Open DevTools (F12) → Network tab and check Preserve log.',
        'While browsing this #/docs Beginner Guide, confirm 0 outbound network requests occur after initial page assets load.',
        'In the Sweeper Wizard, switch Environment to Testnet (Base Sepolia or BSC Testnet) using a separate throwaway test wallet, run a scan/sweep, and confirm requests go strictly to your selected HTTPS RPC endpoint containing only standard JSON-RPC calls (eth_chainId, eth_call, eth_sendRawTransaction) — zero seed words or keys.',
        'Click Wipe Memory & Reset at the end to zero every Uint8Array buffer (fill(0)) and terminate the Web Worker.',
      ],
    },
  },
  ar: {
    demoBanner:
      'وضع الدليل التفاعلي — يعمل بالكامل على بيانات تجريبية ثابتة ولا يتصل أبداً بمحفظتك أو الـ Web Worker.',
    backToWizard: 'العودة لمعالج السحب',
    overviewNav: 'نظرة عامة',
    lessonsHeading: 'جولة تعليمية من 4 خطوات',
    overviewTitle: 'كيف يعمل سحب محافظ EVM الهرمية (HD)',
    overviewSubtitle:
      'تعرّف على عناوين الإيداع المشتقة، وتمويل نقص الغاز التلقائي، وحماية الأرصدة الصغيرة (الغبار)، والسحب القابل للاستئناف دون تخزين أي أسرار.',
    startLesson1: 'ابدأ الدرس الأول',
    nextLesson: 'الدرس التالي',
    prevLesson: 'الدرس السابق',
    openWizardTestnet: 'فتح معالج السحب (اختر Testnet للتجربة)',
    testnetCtaNote:
      'يفتح معالج السحب الرئيسي (الوضع الافتراضي هو Mainnet). للتجربة الآمنة دون مخاطرة، بدّل البيئة في الخطوة 1 إلى Testnet (Base Sepolia أو BSC Testnet) واستخدم محفظة اختبار منفصلة بعملات faucet مجانية.',
    lessons: [
      {
        num: '01',
        route: '/docs/setup/1',
        shortTitle: 'المحافظ الهرمية والاشتقاق',
        summary: 'كيف يولّد المسار m/44\'/60\'/0\'/0/i عناوين الإيداع ولماذا تبقى الخزينة الباردة منفصلة.',
      },
      {
        num: '02',
        route: '/docs/setup/2',
        shortTitle: 'تمويل الغاز ورسوم L2',
        summary: 'فحص الغاز الموجود مسبقاً، هوامش بيانات L1، وحماية الفهرس 0 كمموّل غاز.',
      },
      {
        num: '03',
        route: '/docs/setup/3',
        shortTitle: 'حماية الغبار والرسوم',
        summary: 'استخدام MIN_SWEEP_USD وMAX_GWEI ونسبة الغاز 5% لمنع السحب الخاسر.',
      },
      {
        num: '04',
        route: '/docs/setup/4',
        shortTitle: 'الاستئناف الآمن ومسح الذاكرة',
        summary: 'نقاط استئناف خالية من الأسرار، تدقيق الشبكة في DevTools، وتصفير الذاكرة.',
      },
    ],
    lesson1: {
      title: '٠١. المحافظ الهرمية (HD) ومسارات الاشتقاق',
      intro:
        'تقوم المحفظة الهرمية باشتقاق آلاف عناوين الإيداع الفريدة من عبارة استرداد BIP-39 واحدة عبر المسار القياسي m/44\'/60\'/0\'/0/i. يصدّر التجار المفتاح العام الممتد (xpub) فقط للخادم لتوليد عنوان لكل فاتورة دون كشف أي مفتاح خاص. لدفعات 50–200 عنوان، يُنصح بلصق رابط HTTPS RPC شخصي مجاني (مثل Alchemy أو QuickNode أو Ankr) في الخطوة 1 لتجنب قيود معدل الطلبات (429) على النقاط العامة.',
      separationTitle: 'القاعدة الذهبية: افصل محفظة الاستقبال عن الخزينة الباردة',
      separationBody:
        'لا تُدخل أبداً عبارة استرداد محفظتك الباردة (Hardware Wallet) في أي تطبيق ويب. استخدم فقط عبارة محفظة الإيداعات المؤقتة عند السحب، والصق العنوان العام 0x لخزينتك الباردة كوجهة للاستلام.',
      explorerTitle: 'مستكشف مسار الاشتقاق التفاعلي (بيانات تجريبية)',
      selectIndexLabel: 'اختر الفهرس المشتق',
      derivedPathLabel: 'مسار الاشتقاق',
      derivedAddressLabel: 'العنوان العام المشتق',
      roleLabel: 'الدور التوضيحي',
    },
    lesson2: {
      title: '٠٢. تمويل الغاز الأصلي وآلية رسوم الطبقة الثانية (L2)',
      intro:
        'عندما يستقبل عنوان فرعي جديد عملات USDT أو USDC يكون رصيده من BNB أو ETH صفراً، فلا يستطيع دفع رسوم الشبكة لإرسال التوكنات. يفحص One-Click Sweeper الغاز الموجود مسبقاً أولاً ويموّل النقص الدقيق فقط.',
      calculatorTitle: 'حاسبة نقص الغاز التفاعلية (بيانات تجريبية)',
      networkLabel: 'اختر شبكة EVM',
      existingGasLabel: 'رصيد الغاز الموجود مسبقاً في العنوان',
      requiredGasLabel: 'رسوم السحب المطلوبة (تشمل هامش L2)',
      exactTopUpLabel: 'مقدار التمويل الدقيق المرسل من المموّل',
      savedNotice: 'العنوان يملك غازاً كافياً مسبقاً — لا حاجة لمعاملة تمويل!',
      funderGuardTitle: 'حماية الفهرس 0 وبوابة التحقق المسبق للرصيد',
      funderGuardBody:
        'عندما يعمل الفهرس 0 كمموّل غاز، لا يموّل النظام الفهرس 0 لنفسه أبداً ويستثنيه من سحب العملة الأساسية. كما تتحقق الخطوة 3 من أن رصيد المموّل يكفي لجميع التحويلات ورسومه الخاصة قبل السماح بالتنفيذ.',
    },
    lesson3: {
      title: '٠٣. حماية الأرصدة الصغيرة (الغبار) والعائد السلبي',
      intro:
        'سحب إيداع بقيمة $1.85 أثناء ارتفاع الرسوم قد يستهلك غازاً أكثر من قيمة الرصيد نفسه. حرّك الضوابط التجريبية أدناه لترى كيف تقوم حدود MIN_SWEEP_USD ونسبة الغاز بتصفية الأرصدة تلقائياً.',
      simulatorTitle: 'محاكي فلتر الغبار التفاعلي (بيانات تجريبية)',
      minUsdLabel: 'الحد الأدنى للسحب (دولار)',
      maxGasRatioLabel: 'أقصى نسبة غاز (%)',
      estGasUsdLabel: 'تكلفة الغاز التقديرية للسحب (دولار)',
      eligibleLabel: 'مؤهل للسحب',
      filteredLabel: 'تمت تصفيته (غبار / رسوم مرتفعة)',
      funderProtectedLabel: 'مموّل الغاز #0',
    },
    lesson4: {
      title: '٠٤. آلة الحالة القابلة للاستئناف وتنظيف الذاكرة',
      intro:
        'انقطاع الاتصال وارد خاصة على الجوال. يتتبع One-Click Sweeper كل عنوان عبر المراحل PENDING_GAS ← GAS_SENT ← SWEEP_SENT ← DONE ويحفظ البيانات العامة فقط (الفهرس، العنوان، الحالة، معرف المعاملة) في localStorage وملف JSON قابل للتصدير دون أي أسرار.',
      stepperTitle: 'محاكي الاستئناف بعد انقطاع الشبكة',
      cexWarningTitle: 'لا تسحب مباشرة إلى عناوين إيداع المنصات المركزية (CEX)',
      cexWarningBody:
        'قم دائماً بتجميع الأرصدة في محفظة باردة ذاتية الحفظ (محفظة أجهزة أو محفظة متعددة التوقيع) أولاً. إرسال عشرات المعاملات المجمّعة مباشرة إلى عنوان إيداع في منصة مركزية قد يؤدي إلى تجميد الأموال بسبب فحوصات الامتثال/AML أو عدم احتساب الإيداع تلقائياً. اسحب إلى خزينتك الباردة أولاً ثم حوّل إلى المنصة بمعاملة واحدة واضحة عند الحاجة.',
      devtoolsTitle: 'تحقق بنفسك عبر أدوات المطورين (DevTools)',
      devtoolsSteps: [
        'افتح أدوات المطورين (F12) ← تبويب Network وفعّل Preserve log.',
        'أثناء تصفح هذا الدليل التفاعلي (#/docs)، تأكد من وجود 0 طلبات شبكة خارجية بعد تحميل ملفات الصفحة.',
        'في معالج السحب، بدّل البيئة إلى Testnet (Base Sepolia أو BSC Testnet) باستخدام محفظة اختبار منفصلة، ونفّذ فحصاً أو سحباً تجريبياً لتتأكد أن الطلبات تذهب حصراً إلى رابط HTTPS RPC المختار وتحوي طلبات JSON-RPC قياسية فقط دون أي كلمات سرية.',
        'اضغط مسح الذاكرة وإعادة التعيين في النهاية لتصفير جميع مخازن Uint8Array عبر fill(0) وإنهاء الـ Worker.',
      ],
    },
  },
};

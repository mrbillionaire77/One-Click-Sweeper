export type XpubWordCount = 12 | 24;

export interface XpubPreviewAddress {
  index: number;
  derivationPath: string;
  address: `0x${string}`;
}

export interface XpubCreateResult {
  mode: 'create';
  wordCount: XpubWordCount;
  mnemonic: string;
  derivationBasePath: "m/44'/60'/0'/0";
  xpub: string;
  previewAddresses: XpubPreviewAddress[];
}

export interface XpubExtractResult {
  mode: 'extract';
  wordCount: number;
  derivationBasePath: "m/44'/60'/0'/0";
  xpub: string;
  previewAddresses: XpubPreviewAddress[];
}

export type XpubResult = XpubCreateResult | XpubExtractResult;

export type XpubErrorCode = 'INVALID_MNEMONIC' | 'CANCELLED' | 'UNKNOWN';

export type XpubWorkerRequest =
  | {
      id: string;
      type: 'CREATE_WALLET';
      payload: {
        wordCount: XpubWordCount;
        previewCount?: number;
      };
    }
  | {
      id: string;
      type: 'EXTRACT_XPUB';
      payload: {
        mnemonic: string;
        previewCount?: number;
      };
    }
  | {
      id: string;
      type: 'WIPE';
    };

export type XpubWorkerResponse =
  | {
      id: string;
      type: 'RESULT';
      payload: XpubResult;
    }
  | {
      id: string;
      type: 'WIPED';
      payload: { zeroedBuffers: number };
    }
  | {
      id: string;
      type: 'ERROR';
      payload: {
        code: XpubErrorCode;
        message: string;
      };
    };

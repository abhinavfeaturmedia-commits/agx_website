// Client-side Vault display helper (Server-side AES-256-GCM handles all real encryption & decryption)
const PROTECTED_PLACEHOLDER = '__PROTECTED__';

export const cryptoService = {
  isEncrypted(value?: string): boolean {
    if (!value) return false;
    return value === PROTECTED_PLACEHOLDER || value.startsWith('enc:v1:') || value.startsWith('enc:v2:');
  },

  isProtected(value?: string): boolean {
    return Boolean(value && (value === PROTECTED_PLACEHOLDER || value.startsWith('enc:')));
  },

  // Secrets are sent over TLS directly to the server to be encrypted with VAULT_MASTER_KEY
  async encrypt(plaintext: string): Promise<string> {
    return plaintext ? plaintext.trim() : '';
  },

  async decrypt(value: string): Promise<string> {
    if (!value || this.isProtected(value)) return '';
    return value;
  }
};

import * as bip39 from 'bip39';

// Generates a new 24-word master mnemonic. Store it OFFLINE / in your KMS. Anyone with it controls all funds.
console.log(bip39.generateMnemonic(256));

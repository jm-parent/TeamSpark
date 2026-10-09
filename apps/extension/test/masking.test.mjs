import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSensitiveField, recordedInput } from '../src/masking.js';

test('champs sensibles : type, autocomplete, nom ou libellé', () => {
  for (const field of [
    { type: 'password' },
    { type: 'file' },
    { type: 'text', autocomplete: 'one-time-code' },
    { type: 'text', autocomplete: 'cc-number' },
    { type: 'text', name: 'user_password_confirm' },
    { type: 'text', label: 'Mot de passe' },
    { type: 'text', label: 'Code PIN' },
    { type: 'text', id: 'apiKey' },
    { type: 'text', name: 'iban' },
    ...['Numéro de carte', 'Code de vérification', 'Clé API', 'Jeton', 'Cryptogramme', 'Mdp', 'Clé secrète', 'Jeton d’accès', 'Code confidentiel', 'RIB', 'Numéro de sécurité sociale', 'Code à usage unique', 'Contraseña'].map((label) => ({ type: 'text', label })),
    ...['pin_code', 'pincode', 'PIN1', 'csc', 'cc-csc', 'securityCode', 'ccnum', 'cle_api', 'api.key', 'private_key', 'privateKey', 'auth_code', 'swift'].map((name) => ({ type: 'text', name })),
    { type: 'text', label: 'Code', hint: 'Votre code de vérification' },
  ]) {
    assert.equal(isSensitiveField(field), true, JSON.stringify(field));
  }
  for (const field of [{ type: 'text', name: 'email', label: 'Email' }, { type: 'text', label: 'Nom du rapport' }, { type: 'text', label: 'Description' }, { type: 'text', label: 'Rechercher' }, { type: 'search', name: 'q' }, {}]) {
    assert.equal(isSensitiveField(field), false, JSON.stringify(field));
  }
  assert.equal(isSensitiveField(null), false);
  assert.equal(isSensitiveField(undefined), false);
});

test('recordedInput : valeur tronquée, jamais celle d\'un champ sensible', () => {
  assert.deepEqual(recordedInput({ type: 'password' }, 'secret'), { masked: true });
  assert.deepEqual(recordedInput({ type: 'text', label: 'Nom' }, 'Ventes T3'), { value: 'Ventes T3' });
  assert.equal(recordedInput({ type: 'text' }, 'x'.repeat(900)).value.length, 500);
  assert.deepEqual(recordedInput({ type: 'text' }, undefined), { value: '' });
});
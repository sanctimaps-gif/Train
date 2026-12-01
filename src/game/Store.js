// Extensions facultatives. AUCUN achat n'est simulé : un pack n'est
// déverrouillé que sur présentation d'un reçu validé par un fournisseur de
// paiement de la plateforme (Steam, App Store, Google Play, Stripe…) et,
// idéalement, vérifié côté serveur. Sans fournisseur configuré, l'achat est
// indisponible et le contenu reste verrouillé.

export const PACKS = [
  { id: 'alpes', name: 'Pack Alpes', price: 9.99, currency: 'EUR', levels: 7, description: 'Rampes, crémaillères, neige, viaducs et tunnels hélicoïdaux.' },
  { id: 'japon', name: 'Pack Japon', price: 12.99, currency: 'EUR', levels: 3, description: 'Grande vitesse, métropoles, cerisiers en fleurs.' },
  { id: 'royaume-uni', name: 'Pack Royaume-Uni', price: 7.99, currency: 'EUR', levels: 1, description: 'Highlands écossais, matériel britannique.' },
  { id: 'nordique', name: 'Pack Nordique', price: 8.99, currency: 'EUR', levels: 3, description: 'Grand Nord, aurores, blizzards.' },
  { id: 'industrie', name: 'Pack Industrie', price: 9.99, currency: 'EUR', levels: 6, description: 'Mines, raffineries, triage, logistique.' },
  { id: 'historique', name: 'Pack Historique', price: 9.99, currency: 'EUR', levels: 5, description: 'Vapeur, âge d\'or, électrification.' },
  { id: 'ports', name: 'Pack Ports', price: 7.99, currency: 'EUR', levels: 2, description: 'Grands ports maritimes, lagunes.' },
  { id: 'metropoles', name: 'Pack Métropoles', price: 12.99, currency: 'EUR', levels: 7, description: 'Paris, Londres, Berlin, New York, réseaux souterrains.' },
  { id: 'futuriste', name: 'Pack Futuriste', price: 9.99, currency: 'EUR', levels: 6, description: 'Maglev, mégapoles flottantes.' },
  { id: 'monde', name: 'Pack Monde entier', price: 14.99, currency: 'EUR', levels: 7, description: 'Transsibérien, Andes, Rocheuses, Outback.' },
];

/** Interface d'un fournisseur de paiement. */
export class PaymentProvider {
  get available() { return false; }
  get name() { return 'aucun'; }
  /** @returns {Promise<{ok:boolean, receipt?:string, error?:string}>} */
  async purchase() { return { ok: false, error: 'Fournisseur de paiement non configuré.' }; }
  /** Vérifie un reçu (doit être fait côté serveur en production). */
  async verify() { return false; }
  async restore() { return []; }
}

/** Fournisseur par défaut : aucun paiement possible. */
export class UnavailablePaymentProvider extends PaymentProvider {}

export class Store {
  constructor({ provider = new UnavailablePaymentProvider(), entitlements = {} } = {}) {
    this.provider = provider;
    // droits : packId -> {receipt, verifiedAt}
    this.entitlements = { ...entitlements };
  }

  owns(packId) { return !packId || !!this.entitlements[packId]?.verifiedAt; }

  async buy(packId) {
    const pack = PACKS.find((p) => p.id === packId);
    if (!pack) return { ok: false, error: 'Pack inconnu.' };
    if (!this.provider.available) return { ok: false, error: 'Achat indisponible : aucun système de paiement sécurisé n\'est configuré sur cette plateforme.' };
    const res = await this.provider.purchase(pack);
    if (!res.ok || !res.receipt) return { ok: false, error: res.error ?? 'Achat annulé.' };
    const valid = await this.provider.verify(pack, res.receipt);
    if (!valid) return { ok: false, error: 'Reçu refusé par la vérification.' };
    this.entitlements[packId] = { receipt: res.receipt, verifiedAt: new Date().toISOString() };
    return { ok: true };
  }

  async restore() {
    if (!this.provider.available) return { ok: false, error: 'Aucun fournisseur de paiement configuré.' };
    const list = await this.provider.restore();
    for (const r of list) if (await this.provider.verify({ id: r.packId }, r.receipt)) this.entitlements[r.packId] = { receipt: r.receipt, verifiedAt: new Date().toISOString() };
    return { ok: true, count: list.length };
  }

  serialize() { return { entitlements: this.entitlements }; }
}

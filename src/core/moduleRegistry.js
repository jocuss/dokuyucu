/**
 * DOKUYUCU - Moduler Eklenti Kayit Sistemi
 */

class ModuleRegistry {
  constructor() {
    this.modules = new Map();
  }

  register(mod) {
    if (!mod || !mod.id) {
      throw new Error('Modül geçerli bir "id" alanına sahip olmalıdır.');
    }
    this.modules.set(mod.id, mod);
  }

  get(id) {
    return this.modules.get(id) || null;
  }

  list() {
    return Array.from(this.modules.values()).sort((a, b) => (a.order || 99) - (b.order || 99));
  }
}

export const moduleRegistry = new ModuleRegistry();

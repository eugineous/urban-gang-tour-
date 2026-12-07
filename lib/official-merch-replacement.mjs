const auditAction = 'official_merch_replaces_color_blast';

/** One transaction. Preserve the old product rows, variants and order snapshots. */
export async function replaceColorBlast(client, catalogue) {
  const {officialMerchProducts, retiredColorBlastIds, officialMerchVariantLabel, merchVariantColour, getOfficialMerchImage} = catalogue;
  const replacements = officialMerchProducts.map(product => ({id: product.id, oldId: product.id.replace(/^ugt-/, 'cb-'), product}));
  const ids = replacements.map(item => item.id);
  await client.query('BEGIN');
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ugt-official-merch-replacement-v1'))");
    const {rows: existing} = await client.query(
      'SELECT id, active, price, made_to_order, inventory_tracked FROM products WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',
      [[...retiredColorBlastIds, ...ids]],
    );
    const newRows = existing.filter(row => ids.includes(row.id));
    if (newRows.length) {
      const {rows: audit} = await client.query('SELECT 1 FROM audit_log WHERE action=$1 LIMIT 1', [auditAction]);
      if (audit.length && newRows.length === ids.length && !existing.some(row => retiredColorBlastIds.includes(row.id) && row.active)) {
        await client.query('ROLLBACK');
        return {alreadyApplied: true, replacementProducts: ids.length};
      }
      throw new Error('replacement_ids_already_in_use');
    }
    const {rows: oldOptions} = await client.query(
      'SELECT product_id, label, price_adjustment FROM merch_variants WHERE product_id=ANY($1::text[]) AND active ORDER BY id FOR UPDATE',
      [replacements.map(item => item.oldId)],
    );
    const products = [];
    const options = [];
    for (const {id, oldId, product} of replacements) {
      const old = existing.find(row => row.id === oldId);
      if (!old?.active || !old.made_to_order || old.inventory_tracked || old.price <= 0) {
        throw new Error('expected_active_made_to_order_product_required: '+oldId);
      }
      const variants = oldOptions.filter(option => option.product_id === oldId);
      if (!variants.length) throw new Error('replacement_variants_required: '+oldId);
      products.push({id, name: product.name, price: old.price, image: product.image, category: product.category, description: product.description});
      for (const [index, option] of variants.entries()) {
        const label = officialMerchVariantLabel(option.label);
        if (!getOfficialMerchImage(id, merchVariantColour(label)) || old.price + option.price_adjustment <= 0) {
          throw new Error('replacement_colour_or_price_unconfirmed: '+oldId+' / '+label);
        }
        options.push({product_id: id, label, price_adjustment: option.price_adjustment, sku: 'UGT-LOGO-'+id.slice(4).toUpperCase()+'-'+(index+1)});
      }
    }
    await client.query(
      `INSERT INTO products(id, name, price, image, category, description, active, made_to_order, inventory_tracked)
       SELECT id, name, price, image, category, description, true, true, false
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, name text, price int, image text, category text, description text)`,
      [JSON.stringify(products)],
    );
    await client.query(
      `INSERT INTO merch_variants(product_id, label, sku, price_adjustment, active)
       SELECT product_id, label, sku, price_adjustment, true
       FROM jsonb_to_recordset($1::jsonb) AS x(product_id text, label text, sku text, price_adjustment int)`,
      [JSON.stringify(options)],
    );
    const {rows: archived} = await client.query(
      'UPDATE products SET active=false, updated_at=now() WHERE id=ANY($1::text[]) AND active RETURNING id',
      [retiredColorBlastIds],
    );
    await client.query(
      'INSERT INTO audit_log(actor, action, detail) VALUES ($1, $2, $3::jsonb)',
      ['owner-authorized-operator', auditAction, JSON.stringify({archived: archived.map(row => row.id), replacements: ids})],
    );
    await client.query('COMMIT');
    return {alreadyApplied: false, retiredProducts: archived.length, replacementProducts: ids.length, replacementOptions: options.length};
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

import { apiFetch } from "./api";
import { db, type CachedProduct, type CachedModifierGroup } from "./db";

interface ApiModifierGroup extends Omit<CachedModifierGroup, "product_id"> {}

interface ApiProduct extends CachedProduct {
  modifier_groups?: ApiModifierGroup[];
}

interface ProductsResponse {
  data: ApiProduct[];
}

export async function syncProductsFromApi(): Promise<void> {
  const { data } = await apiFetch<ProductsResponse>("/products");

  const products: CachedProduct[] = data.map(({ modifier_groups, ...product }) => product);
  const modifierGroups: CachedModifierGroup[] = data.flatMap((product) =>
    (product.modifier_groups ?? []).map((group) => ({ ...group, product_id: product.id })),
  );

  await db.products.bulkPut(products);
  await db.modifierGroups.bulkPut(modifierGroups);
}

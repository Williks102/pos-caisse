import { apiFetch } from "./api";
import { db, type CachedProduct } from "./db";

interface ProductsResponse {
  data: CachedProduct[];
}

export async function syncProductsFromApi(): Promise<void> {
  const { data } = await apiFetch<ProductsResponse>("/products");
  await db.products.bulkPut(data);
}

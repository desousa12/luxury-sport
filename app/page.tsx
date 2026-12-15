import { ProductCatalog } from "../components/ProductCatalog";
import { getStoreData } from "../lib/supabase";
import { connection } from "next/server";

export default async function HomePage() {
  await connection();
  const storeData = await getStoreData();

  return (
    <ProductCatalog
      initialProducts={storeData.products}
      categories={storeData.categories}
      settings={storeData.settings}
      catalogError={storeData.error}
    />
  );
}

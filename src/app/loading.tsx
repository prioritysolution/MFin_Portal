import { BrandLoaderBase } from "@/components/shared/BrandLoaderBase";

/** Root-level initial loading boundary rendered before locale context resolves. */
export default function RootLoading() {
  return <BrandLoaderBase variant="fullscreen" />;
}

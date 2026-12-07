"use client";

import { createContext, useContext, useState, ReactNode } from "react";

interface ProductPageContextType {
  variantId: string;
  setVariantId: (id: string) => void;
}

const ProductPageContext = createContext<ProductPageContextType | null>(null);

export function ProductPageProvider({
  children,
  initialVariantId,
}: {
  children: ReactNode;
  initialVariantId: string;
}) {
  const [variantId, setVariantId] = useState(initialVariantId);

  return (
    <ProductPageContext.Provider value={{ variantId, setVariantId }}>
      {children}
    </ProductPageContext.Provider>
  );
}

export function useProductVariant() {
  const context = useContext(ProductPageContext);
  if (!context) {
    throw new Error("useProductVariant must be used within ProductPageProvider");
  }
  return context;
}

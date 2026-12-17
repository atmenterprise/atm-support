import { createContext, useContext, useMemo } from 'react';
import { useApi } from './api.js';

// Products come from data/products.json through the API, so the list is never hardcoded here.
const ProductsContext = createContext(null);

export function ProductsProvider({ children }) {
  const { data, error, loading, reload } = useApi('/api/products');

  const value = useMemo(() => {
    const all = data?.products ?? [];
    return {
      all,
      active: all.filter(product => product.active),
      byId: new Map(all.map(product => [product.id, product])),
      error,
      loading,
      reload,
    };
  }, [data, error, loading, reload]);

  return <ProductsContext.Provider value={value}>{children}</ProductsContext.Provider>;
}

export function useProducts() {
  return useContext(ProductsContext);
}

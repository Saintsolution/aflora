import { getProductCollection, getProductCollectionLabel } from '../collections';
import { nomeFashion } from '../catalog/nomeFashion';
import type { Product } from '../products';
import type { MetricsData } from './metrics';

export function safeProductName(raw: string): string {
  const fallback = 'Peça Aflora';
  const text = raw.trim();
  // Reject contact details, long numeric identifiers, links and credential markers,
  // including those hidden in parenthesized catalog text.
  const sensitive = /@|https?:|www\.|\b(?:senha|password|token|cpf|cnpj|telefone|celular|email|e-mail|whatsapp)\b|(?:\d[\s().-]*){8,}/i;
  const display = nomeFashion(text);
  if (!display || display.length > 100 || sensitive.test(text) || !/^[\p{L}\p{M}\p{N}\s,.'’&/+\-–]+$/u.test(display)) return fallback;
  return display;
}

export function productMetrics(piece: Product, list: string): MetricsData {
  const candidate = piece.catalog_id ?? piece.id;
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidate) ? candidate.toLowerCase() : null;
  return { item_id:id, item_name:safeProductName(piece.name), item_list_name:list, collection_id:getProductCollection(piece), collection_name:getProductCollectionLabel(piece) || 'Sem coleção' };
}

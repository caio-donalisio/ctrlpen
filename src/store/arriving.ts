// The print the helper is still converting, if any.
import { create } from 'zustand'

export interface Arriving {
  /** The page being converted, from 1, and how many there are; 0 if not known yet. */
  page: number
  pages: number
}

export const useArriving = create<{ print: Arriving | null }>(() => ({ print: null }))

/**
 * @license
 * 翼声 (Yisheng) - 荣誉中心 Store
 */
import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { Honor } from '@/types';
import { INITIAL_HONORS } from '@/mock/data';
import { getStored, setStored } from '@/services/api';

const HONORS_KEY = 'yisheng_honors_v1';

export const useHonorStore = defineStore('honor', () => {
  const honors = ref<Honor[]>(getStored<Honor[]>(HONORS_KEY, INITIAL_HONORS));
  const activeCertificate = ref<Honor | null>(null);

  function openCertificate(honor: Honor) {
    activeCertificate.value = honor;
  }

  function closeCertificate() {
    activeCertificate.value = null;
  }

  function addHonor(payload: Omit<Honor, 'id'>) {
    honors.value.unshift({
      ...payload,
      id: `hnr_${Date.now()}`
    });
    setStored(HONORS_KEY, honors.value);
  }

  return {
    honors,
    activeCertificate,
    openCertificate,
    closeCertificate,
    addHonor
  };
});

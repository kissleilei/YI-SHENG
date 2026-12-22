/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<{}, {}, any>;
  export default component;
}

// vite alias：构建用脱敏目录、dev 用真实目录，统一声明为数组模块让 tsc 通过
declare module '@dir-data' {
  const data: unknown[];
  export default data;
}

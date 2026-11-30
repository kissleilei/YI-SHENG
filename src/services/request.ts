/**
 * @license
 * 翼声 (Yisheng) - Axios HTTP 请求客户端
 * 前缀 /api/v1/，支持拦截器、Token 凭据注入与全局错误提示
 */
import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios';

export interface ApiResponse<T = any> {
  code: number;
  message: string;
  data: T;
  timestamp: number;
}

// 创建统一 Axios 实例
export const request: AxiosInstance = axios.create({
  baseURL: '/api/v1',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
});

// 请求拦截器
request.interceptors.request.use(
  (config) => {
    // 注入当前用户鉴权 Token
    const token = localStorage.getItem('yisheng_token') || 'mock_jwt_token_user_001';
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 响应拦截器
request.interceptors.response.use(
  (response: AxiosResponse<ApiResponse>) => {
    const res = response.data;
    // 兼容标准 ApiResponse 与原生 Mock 响应
    if (res && typeof res.code === 'number') {
      if (res.code === 200 || res.code === 0) {
        return res.data;
      }
      return Promise.reject(new Error(res.message || '系统繁忙，请稍后再试'));
    }
    return response.data;
  },
  (error) => {
    const message = error.response?.data?.message || error.message || '网络请求异常';
    return Promise.reject(new Error(message));
  }
);

export default request;

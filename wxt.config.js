import { defineConfig } from 'wxt';

const permissions = ['storage', 'activeTab', 'unlimitedStorage'];
const hostPermissions = [
    'https://api.bilibili.com/*',
    'https://www.bilibili.com/*',
    'https://bsb.prts.cc/*',
    'https://bsb.mugendaimewtype.com/*',
    'https://www.youtube.com/*',
    'https://i.ytimg.com/*',
    'https://*.hdslb.com/*',
    'https://raw.githubusercontent.com/*',
    'https://pan.quark.cn/*'
];

// See https://wxt.dev/api/config.html
export default defineConfig({
    manifest: ({ browser }) => ({
        ...(browser === 'chrome'
            ? { name: 'B2Y · 多维匹配', version_name: '2.0.1 · 广告时间轴同步' }
            : {}),
        permissions,
        host_permissions: [...hostPermissions, 'https://b23.tv/*'],
        ...(browser === 'firefox'
            ? {
                  browser_specific_settings: {
                      gecko: {
                          // 与 Firefox 附加组件商店上的扩展 ID 保持一致
                          id: '{7e307fde-371b-495e-b65f-e1b637953867}',
                          data_collection_permissions: {
                              required: ['browsingActivity', 'searchTerms', 'websiteContent']
                          }
                      }
                  }
              }
            : {})
    })
});

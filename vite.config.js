import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import UnoCSS from 'unocss/vite';
import { resolve } from 'path';
import AutoImport from 'unplugin-auto-import/vite';
import Components from 'unplugin-vue-components/vite';
import ElementPlusStyle from 'unplugin-element-plus/vite';
import { ElementPlusResolver, AntDesignVueResolver } from 'unplugin-vue-components/resolvers';
import vueJsx from '@vitejs/plugin-vue-jsx';
import VueSetupExtend from 'vite-plugin-vue-setup-extend';
import compressPlugin from 'vite-plugin-compression';

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  /*
    当前生效的 UI 库实现，取值 'ele' | 'ant'（见 .env 中的 VITE_UI_LIB）
    目前只用于生产构建时决定把哪个 UI 库单独打成一个 chunk
    注意这里用 __dirname 而非 process.cwd()，以保证从任意工作目录执行 vite 都能定位到 .env
  */
  const UI_LIB = loadEnv(mode, __dirname).VITE_UI_LIB || 'ele';
  return {
    server: {
      host: '0.0.0.0',
      port: 8088,
      /*
        本项目是纯前端项目，没有后端：接口演示由 npm run mock 交给 mock 扩展处理，
        因此这里不再保留空的 /api 代理（空 target 会让所有 /api 请求 500）。
        接入真实后端时在此补上，例如：
        proxy: {
          '/api': {
            target: 'http://127.0.0.1:3000',
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/api/, ''),
          },
        }
      */
    },
    plugins: [
      vue(),
      // UnoCSS：只用于 flex 布局类，规则见根目录 uno.config.js
      UnoCSS(),
      /*
        按需引入 element-plus 样式：为手写的 import { ElXxx } from 'element-plus'
        自动补上 element-plus/es/components/<xxx>/style/css
        用于兜住 resolver 覆盖不到的场景——手动导入的组件（ElMessage、ElDialog 等）和
        通过 h() 渲染的组件，unplugin-* 的 resolver 不会为已显式导入的标识符注入样式
      */
      ElementPlusStyle(),
      //自动引入ES模块
      AutoImport({
        include: [
          /\.[tj]sx?$/, // .ts, .tsx, .js, .jsx
          /\.vue$/,
          /\.vue\?vue/, // .vue
        ],
        //引入index.js中的模块
        fileFilter: (filePath) => {
          return /\.(js|ts)$/.test(filePath) && !filePath.includes('node_modules');
        },
        resolvers: [ElementPlusResolver()], //自动引入element-plus组件
        imports: ['vue', 'vuex', 'vue-router'],
        // 工具目录：src/utils 与 src/api 参与自动导入（本项目没有 genesis 目录，已移除该项）
        dirs: ['./src/utils', './src/api'],
        eslintrc: {
          enabled: true,
        },
      }),
      //自动按需引入vue组件
      Components({
        resolvers: [
          ElementPlusResolver(),
          AntDesignVueResolver({
            importStyle: false,
            resolveIcons: true,
          }),
        ], //自动引入element-plus、antD组件
        directoryAsNamespace: true, //解决命名冲突
        include: [/\.vue$/, /\.vue\?vue/, /\.jsx$/, /\.tsx$/],
      }),
      vueJsx({
        transformOn: true,
        mergeProps: true,
      }), //vue文件中使用jsx
      VueSetupExtend(), //支持在setup标签中直接添加vue组件name属性
      command === 'build' &&
        mode === 'prod' &&
        compressPlugin({
          ext: '.gz',
          algorithm: 'gzip',
          deleteOriginFile: true,
        }), //构建的 prod 模式下开启gzip压缩（原先误写成 serve，导致构建始终不压缩）
    ].filter((i) => !!i),
    resolve: {
      // 只保留 src 别名；原先指向不存在目录 src/genesis 的 @ui-kit / @common 与 core/@ui 重定向已随复制残留移除
      alias: {
        '@': resolve(__dirname, 'src'),
      },
      extensions: ['.mjs', '.js', '.ts', '.jsx', '.tsx', '.json', '.vue'],
    },
    css: {
      preprocessorOptions: {
        scss: {
          //自动引入全局scss变量定义文件
          additionalData: '@use "/src/styles/vars.scss" as *;',
          charset: false,
          api: 'modern',
        },
      },
      postcss: {
        plugins: [
          {
            postcssPlugin: 'internal:charset-removal',
            AtRule: {
              charset: (atRule) => {
                if (atRule.name === 'charset') {
                  atRule.remove();
                }
              },
            },
          },
        ],
      },
    },
    assetsInclude: [
      '**/*.doc',
      '**/*.docx',
      '**/*.xls',
      '**/*.xlsx',
      '**/*.7z',
      '**/*.zip',
      '**/*.rar',
      '**/*.txt',
      '**/*.pdf',
    ],
    build: {
      outDir: 'dist', // 打包输出目录
      assetsDir: 'assets', // 静态资源目录
      sourcemap: false, // 生产环境通常关闭 sourcemap 以保护源码并减小体积
      minify: 'terser', // 使用 terser 压缩 (比 esbuild 压缩率更高，但速度稍慢)
      cssCodeSplit: true, // CSS 代码分割
      chunkSizeWarningLimit: 1500, // 增大 chunk 警告限制
      rollupOptions: {
        output: {
          manualChunks: {
            'vue-vendor': ['vue', 'vue-router', 'pinia'], // 框架相关库单独打包
            // 大型 UI 库单独打包 (按需引入时可选)，跟随 VITE_UI_LIB 决定收哪个库
            'ui-vendor': [UI_LIB === 'ant' ? 'ant-design-vue' : 'element-plus'],
          },
          chunkFileNames: 'assets/chunk/[hash]_[name].js',
          /*
            静态资源统一按扩展名分目录输出。
            原先针对 mock 演示文件单独分流的分支依赖旧项目路径（src/asyncRequestApi/mockFile），
            在新目录结构下 assetInfo.name 只是文件名、永远匹配不到，故移除；
            mock 扩展是通过 glob 拿到的 URL 访问这些文件，输出位置无需固定。
          */
          assetFileNames: 'assets/static/[ext]/[hash]_[name].[ext]',
          entryFileNames: 'assets/entry/[name].js',
        },
      },
      // Terser 压缩配置
      terserOptions: {
        compress: {
          drop_console: true, // 生产环境移除 console
          drop_debugger: true, // 移除 debugger
        },
      },
    },
  };
});

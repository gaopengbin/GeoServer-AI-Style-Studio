/**
 * StyleModel → SLD 1.0.0 XML 编译器。
 *
 * 实现已抽到 @openstyle/compiler；本文件保留为薄壳 re-export，
 * 让项目里 `@/utils/sld-compiler` 的导入路径无痛延续。
 */
export { compileToSld, formatSld, validateStyleModel } from "@openstyle/compiler";

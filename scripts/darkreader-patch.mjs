// Version-pinned build-time corrections for Dark Reader 4.9.133 (MIT).
// Do not alter node_modules. Fail closed if upstream code no longer matches.
import {readFile} from 'node:fs/promises';
export const ENGINE_PATCH='inline-css-variables-v1';
export function patchDarkReader(input){
 let code=input.replace(/\r\n/g,'\n');
 const replace=(before,after)=>{if(code.split(before).length!==2)throw Error('Dark Reader patch mismatch: '+before.slice(0,65));code=code.replace(before,after);};
 replace('function createDynamicStyleOverrides() {\n',`function createDynamicStyleOverrides() {
    // Learn inline definitions before rendering background shorthand fallbacks.
    getInlineStyleElements(document).forEach(el => variablesStore.addInlineStyleForMatching(el.style));
    iterateShadowHosts(document.documentElement, host => getInlineStyleElements(host.shadowRoot).forEach(el => variablesStore.addInlineStyleForMatching(el.style)));
`);
 replace('const inlineStyleCache = new WeakMap();',`let inlineVariableEpoch = 0;
let inlineVariableJobs = new WeakMap();
const inlineVariableElements = new Set();
function clearInlineVariableJob(element, job) {
    for (const property of job.properties) element.style.removeProperty(property);
}
function clearInlineVariableJobs() {
    inlineVariableEpoch++;
    for (const ref of inlineVariableElements) {
        const element = ref.deref();
        if (element) for (const job of inlineVariableJobs.get(element)?.values() ?? []) clearInlineVariableJob(element, job);
    }
    inlineVariableElements.clear();
    inlineVariableJobs = new WeakMap();
}
const inlineStyleCache = new WeakMap();`);
 replace('function stopWatchingForInlineStyles() {\n', 'function stopWatchingForInlineStyles() {\n    clearInlineVariableJobs();\n');
 replace('    const cacheKey = getInlineStyleCacheKey(element, theme);',`    const jobs = inlineVariableJobs.get(element);
    if (jobs) for (const [property, job] of jobs) {
        if (element.style.getPropertyValue(property) !== job.source) {
            clearInlineVariableJob(element, job); jobs.delete(property);
        }
    }
    const cacheKey = getInlineStyleCacheKey(element, theme);`);
 replace(`        function setVarDeclaration(mod) {
            let prevDeclarations = [];
            function setProps(declarations) {
                prevDeclarations.forEach(({property}) => {
                    element.style.removeProperty(property);
                });
                declarations.forEach(({property, value}) => {
                    if (!(value instanceof Promise)) {
                        element.style.setProperty(property, value);
                    }
                });
                prevDeclarations = declarations;
            }
            setProps(mod.declarations);
            mod.onTypeChange.addListener(setProps);
        }`, `        function setVarDeclaration(mod) {
            let jobs = inlineVariableJobs.get(element);
            if (!jobs) {
                jobs = new Map(); inlineVariableJobs.set(element, jobs);
                inlineVariableElements.add(new WeakRef(element));
            }
            const epoch = inlineVariableEpoch;
            function setProps(declarations) {
                if (epoch !== inlineVariableEpoch) return;
                const previous = jobs.get(targetCSSProp);
                if (previous) clearInlineVariableJob(element, previous);
                const job = {source: cssVal, properties: declarations.map(d => d.property)};
                jobs.set(targetCSSProp, job);
                const current = () => epoch === inlineVariableEpoch && !isAsyncCancelled() && element.isConnected && jobs.get(targetCSSProp) === job && element.style.getPropertyValue(targetCSSProp) === cssVal;
                for (const {property, value} of declarations) {
                    if (value instanceof Promise) {
                        value.then(result => {if (result != null && current()) {element.style.setProperty(property, result);inlineStyleCache.set(element, getInlineStyleCacheKey(element, theme));}}).catch(() => {});
                    } else if (value != null && current()) element.style.setProperty(property, value);
                }
            }
            setProps(mod.declarations);
            mod.onTypeChange.addListener(setProps);
        }`);
 replace('    const unsetProps = new Set(Object.keys(overrides));', `    if (element.style && element.getAttribute("style")?.includes("--")) {
        variablesStore.addInlineStyleForMatching(element.style);
        variablesStore.matchVariablesAndDependents();
    }
    const unsetProps = new Set(Object.keys(overrides));`);
 // Unknown shorthand variables may become either a color or an image later.
 // Keep both typed alternatives, with the original fallback as the final option.
 replace('        const newName = nameReplacer(name);', [
 '        const newName = nameReplacer(name);',
 '        const wrap = fallback => {',
 '            if (typeof newName === "string") return fallback ? `var(${newName}, ${fallback})` : `var(${newName})`;',
 '            return `var(${newName.primary}, var(${newName.secondary}, ${fallback || `var(${name})`}))`;',
 '        };'
 ].join('\n'));
 replace('                return `var(${newName}, ${finalFallback})`;', '                return wrap(finalFallback);');
 replace('            return `var(${newName})`;', '            return wrap();');
 replace('        return `var(${newName}, ${newFallback})`;', '        return wrap(newFallback);');
 replace('                        (v) => {\n                            if (this.isVarType(v, VAR_TYPE_BG_COLOR)) {', [
 '                        (v) => {',
 '                            if (property === "background" || property === "background-image") {',
 '                                const color = wrapBgColorVariableName(v), image = wrapBgImgVariableName(v);',
 '                                return property === "background-image" ? {primary: image, secondary: color} : {primary: color, secondary: image};',
 '                            }',
 '                            if (this.isVarType(v, VAR_TYPE_BG_COLOR)) {'
 ].join('\n'));
 replace('                        modifiedValue = replaceCSSVariablesNames(\n                            sourceValue,\n                            (v) => wrapBgColorVariableName(v),\n                            (fallback) => tryModifyBgColor(fallback, theme)\n                        );', '                        modifiedValue = replaceCSSVariablesNames(\n                            sourceValue,\n                            v => ({primary: wrapBgImgVariableName(v), secondary: wrapBgColorVariableName(v)}),\n                            (fallback) => tryModifyBgColor(fallback, theme)\n                        );');
 // Image aliases must inherit image roles, not become an unresolved color.
 replace('        this.unknownBgVars.forEach((v) => {', `        this.unknownBgVars.forEach((v) => {
            if (this.findVarRef(v, ref => this.isVarType(ref, VAR_TYPE_BG_IMG)) != null) {
                this.resolveVariableType(v, VAR_TYPE_BG_IMG); return;
            }`);
 replace('        if (this.definedVars.has(varName)) {\n            return;\n        }', `        if (this.definedVars.has(varName)) {
            const candidate = hasVar ? getVarFallback(value) : value;
            if (/url\\(|(?:linear|radial|conic)-gradient\\(/i.test(candidate) && this.isVarType(varName, VAR_TYPE_BG_COLOR)) this.resolveVariableType(varName, VAR_TYPE_BG_IMG);
            else if (parseColorWithCache(candidate) && this.isVarType(varName, VAR_TYPE_BG_IMG)) this.resolveVariableType(varName, VAR_TYPE_BG_COLOR);
            return;
        }`);
 replace('                    if (!this.isVarType(varName, typeNum)) {', `                    if (/url\\(|(?:linear|radial|conic)-gradient\\(/i.test(sourceValue)) return;
                    if (!this.isVarType(varName, typeNum)) {`);
 return code;
}
export const darkReaderPlugin={name:'darkreader-variable-corrections',setup(build){let applied=false;build.onEnd(()=>{const entries=build.initialOptions.entryPoints??[];if(Array.isArray(entries)&&entries.some(e=>typeof e==='string'&&/(^|[\\/])content\.ts$/.test(e))&&!applied)return {errors:[{text:'Dark Reader correction was not applied to content bundle'}]};});build.onLoad({filter:/[\\/]darkreader[\\/]darkreader\.mjs$/},async args=>{
 const pkg=JSON.parse(await readFile(new URL('../node_modules/darkreader/package.json',import.meta.url),'utf8'));
 if(pkg.version!=='4.9.133')throw Error('Review Dark Reader variable corrections before upgrading');
 const contents=patchDarkReader(await readFile(args.path,'utf8'));applied=true;return {contents,loader:'js'};
});}};

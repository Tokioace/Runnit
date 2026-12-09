// Operator/build-time only. Known real-data targets cannot be synthetic fixtures.
// An unknown ref is not proof of synthetic provenance; operator approval remains required.
export const PRODUCTION_REF='fcbffqcmvgdojsdfwgyt';
export const MIXED_BETA_REF='jyimbfnrqszduomisvfj';
export function isSyntheticTestProjectRef(ref){
 return typeof ref==='string'&&/^[a-z0-9]{20}$/.test(ref)&&ref!==PRODUCTION_REF&&ref!==MIXED_BETA_REF;
}

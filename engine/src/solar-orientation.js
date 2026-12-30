// Shared authored solar path: one clock and one orientation for weather
// lighting and any time-integrated ecological response.
export function solarCycle(hour){
 const angle=((hour-6)*Math.PI)/12,altitude=Math.sin(angle)
 return {altitude,azimuth:-Math.cos(angle)*(altitude>=0?1:-1)}
}
export function solarDirection(axis,altitude,azimuth){
 const angle=axis+azimuth*.98,height=.035+Math.abs(altitude)*(altitude>0?.89:.51)
 return [Math.sin(angle),height,-Math.cos(angle)]
}

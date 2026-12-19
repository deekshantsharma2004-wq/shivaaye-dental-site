// Sunday-closed schema toggle (external file — CSP script-src 'self'
// blocks inline scripts; pehle ye index.html me inline tha aur kabhi
// chalta hi nahi tha, console error har page par. Senior audit H3.)
// Admin Settings (localStorage shivaaye_settings_v3) me Sunday band
// ho to schema se Sunday hat jata hai. Default 7-days-open hai
// (doctor-confirm gate). Note: crawler bina localStorage ke default
// hi dekhega — asal Sunday sthiti doctor confirm ke baad static
// schema me likhni hai, ye sirf usi device par sahi dikhata hai.
// MED-4: Sunday-closed toggle (Admin Settings, localStorage
// shivaaye_settings_v3) schema par bhi laagu — ON ho to
// Sunday openingHours se hat jata hai. Static schema default
// open-7-days hai (doctor-confirm gate); toggle ON karke
// deploy karne par crawler ko bhi yahi milega us device par
// jahan settings sync hain.
try {
  var st = JSON.parse(localStorage.getItem('shivaaye_settings_v3') || '{}')
  if (Array.isArray(st.closedWeekdays) && st.closedWeekdays.indexOf(0) !== -1) {
    var el = document.querySelector('script[type="application/ld+json"]')
    var data = JSON.parse(el.textContent)
    data.openingHoursSpecification.dayOfWeek =
      data.openingHoursSpecification.dayOfWeek.filter(function (d) { return d !== 'Sunday' })
    data.openingHours = 'Mo-Sa 10:00-20:00'
    el.textContent = JSON.stringify(data)
  }
} catch (e) { /* schema default rehta hai */ }

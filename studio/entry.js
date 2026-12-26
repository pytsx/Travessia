import { laboratory } from './lab.js'

const published = document.getElementById('travessia-world')
if (published) {
  laboratory(published.textContent).then(show => {
    show(true)
    document.getElementById('lab-play').click()
  }).catch(error => {
    const status = document.getElementById('lab-status')
    status.textContent = error.message
    status.setAttribute('data-error', '')
  })
} else {
  import('./main.js')
}

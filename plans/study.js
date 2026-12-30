window.hairline = ({ mount, range }) => {
    HL.inject(document);
    const stage = document.getElementById('stage');
    const slider = document.querySelector('input');
    const svg = HL.mk('svg', { viewBox: '69 0 262 320', 'aria-hidden': 'true' }, stage);
    const gap = () => HL.lerp(range[0], range[2], slider.valueAsNumber / 100);
    const villa = mount({ stage, svg, read: {}, embedded: true }, gap());
    let lastValue;
    function update() {
      // The range input rounds to whole steps, even on high-refresh displays.
      if (lastValue === slider.value) return;
      lastValue = slider.value;
      slider.style.setProperty('--gap', slider.value + '%');
      slider.setAttribute('aria-valuetext', slider.value + '% apart');
      villa.set(gap());
    }
    slider.addEventListener('input', update);
    update();
    // Reveal the split on first sight. Any manual input takes over immediately.
    let manual = false;
    const cancelTour = () => { manual = true; gsap.killTweensOf(slider) };
    slider.addEventListener('input', cancelTour);
    stage.addEventListener('pointerdown', cancelTour);
    if (!matchMedia('(prefers-reduced-motion:reduce)').matches &&
        !window.parent.document.documentElement.classList.contains('quiet')) {
      slider.value=0;
      update();
      const host=window.frameElement?.closest('dialog');
      const watch=new MutationObserver(()=>observeWhenVisible());
      const tour = new IntersectionObserver(([entry]) => {
        if ((host&&!host.open)||entry.intersectionRatio < .45) return;
        tour.disconnect();
        watch.disconnect();
        if (manual) return;
        if (window.parent.document.documentElement.classList.contains('quiet')) {
          slider.value = 82;
          update();
          return;
        }
        // Let the sheet finish compositing before redrawing the villa.
        gsap.to(slider, { value:82, delay:host ? .48 : .16, duration:.64, ease:'power3.inOut', onUpdate:update });
      }, {threshold:.45});
      function observeWhenVisible(){
        if (!host||host.open) tour.observe(stage);
        else tour.unobserve(stage);
      }
      if(host)watch.observe(host,{attributes:true,attributeFilter:['open']});
      observeWhenVisible();
    }

    // Keep the initial floor under the same finger throughout a drag.
    let drag;
    stage.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      const scale = svg.getScreenCTM();
      const y = (event.clientY - scale.f) / scale.d;
      drag = { id: event.pointerId, start: event.clientY, value: slider.valueAsNumber,
        rate: (y < 160 ? -200 : 200) / (scale.d * (range[2] - range[0])) };
      stage.setPointerCapture(event.pointerId);
    });
    stage.addEventListener('pointermove', event => {
      if (drag?.id !== event.pointerId) return;
      slider.value = drag.value + (event.clientY - drag.start) * drag.rate;
      update();
    });
    stage.addEventListener('lostpointercapture', () => { drag = null });
  };

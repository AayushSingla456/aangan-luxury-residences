try{if((localStorage.getItem('motion') || (matchMedia('(prefers-reduced-motion:reduce)').matches?'off':'on'))==='off')document.documentElement.classList.add('quiet')}catch{}

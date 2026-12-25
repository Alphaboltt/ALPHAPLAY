                  ))}
                </div>
              </section>
            )}
          </aside>
        </>
      )}
    </div>
  )
}


function isTvRoute(route) { return route?.type === 'tv' }

function ServerMenu({ open, setOpen, selected, onSelect, vidyEnabled }) {
  const current = serverOptions.find(option => option.id === selected) || serverOptions[0]
  return (
    <div className={styles.serverWrap}>
      <span className={styles.serverLabel}>SERVER</span>
      <button type="button" className={styles.serverButton} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {current.label} <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className={styles.serverMenu} role="listbox" aria-label="Server">
          {serverOptions.map(option => (
            <button key={option.id} type="button" role="option" aria-selected={option.id === selected}
              disabled={!option.available || (option.id === 'vidy' && !vidyEnabled)} title={option.id === 'vidy' && !vidyEnabled ? 'Not enabled in runtime configuration' : option.label}
              className={option.id === selected ? styles.serverOptionActive : styles.serverOption}
              onClick={() => { onSelect(option.id); setOpen(false) }}>
              <span>{option.label}</span>{option.id === 'vidy' && !vidyEnabled ? <small>Not enabled</small> : !option.available && <small>{option.note}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

import { Component, ElementRef, EventEmitter, OnDestroy, OnInit, Output, ViewChild, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../core/api/api.service';
import { TranslatePipe, translate } from '../../core/i18n/i18n.service';
import { AuthService } from '../../core/services/auth.service';
import { ClanCreate, ClanList, ClanMemberView, ClanRole, ClanService, ClanSummary, MyClan } from '../../core/services/clan.service';
import { CommunityService } from '../../core/services/community.service';
import { ShortfallService } from '../../core/services/shortfall.service';
import { SoundService } from '../../core/services/sound.service';
import { FaceComponent } from '../faces/face.component';
import { GameIconComponent } from '../game-icon.component';
import { MODAL_STYLES } from '../modals/modal.styles';
import { CLAN_ART_BADGES } from '../../core/clan-badges';
import { ClanCrestComponent } from './clan-crest.component';

type Tab = 'members' | 'chat' | 'ranking' | 'settings' | 'find' | 'create';

const BADGES: readonly string[] = CLAN_ART_BADGES;
const COLORS = ['#f59e0b', '#ef4444', '#ec4899', '#a855f7', '#6366f1', '#3b82f6', '#06b6d4', '#10b981', '#84cc16', '#94a3b8'];

/** Clan window: find / found a clan, or your clan's members, chat, weekly ladder and settings. */
@Component({
  selector: 'app-clan-modal',
  standalone: true,
  imports: [GameIconComponent, TranslatePipe, FaceComponent, FormsModule, ClanCrestComponent],
  template: `
    <div class="backdrop" (click)="closed.emit()">
      <div class="panel-box cm" style="--w: 780px" (click)="$event.stopPropagation(); menu.set(null); heirOpen.set(false)">
        <button class="close" (click)="closed.emit()" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
        <h2 class="title"><app-icon class="t-ico" name="clan" [size]="56" /> {{ 'clan.title' | t }}</h2>

        @if (clans.chest(); as ch) {
          @if (ch.claimable) {
            <div class="chest-ready">
              <span class="c-ico"><app-icon name="chest" /></span>
              <span class="c-txt">
                <strong>{{ 'clan.chestReady' | t: { tier: ch.tier } }}</strong>
                <small>{{ 'clan.chestReadyHint' | t: { pts: ch.clanPoints ?? 0, mine: ch.myPoints ?? 0 } }}</small>
              </span>
              <button class="chunky gold" [disabled]="busy()" (click)="claim()">+{{ ch.coins }} <app-icon name="coin" /></button>
            </div>
          }
        }

        @if (clans.clan(); as c) {
          <header class="hero" [style.--c]="c.color">
            <app-clan-crest [badge]="c.badge" [color]="c.color" [size]="84" />
            <div class="h-text">
              <strong>{{ c.name }} <em>[{{ c.tag }}]</em></strong>
              <small>{{ c.description || ('clan.noDesc' | t) }}</small>
              <span class="meta">
                <span><app-icon name="friends" /> {{ c.members.length }}/{{ c.maxMembers }}</span>
                <span>{{ (c.open ? 'clan.open' : 'clan.closed') | t }}</span>
                @if (c.minLevel > 5) {
                  <span>{{ 'clan.minLevelShort' | t: { n: c.minLevel } }}</span>
                }
              </span>
            </div>
            <div class="h-week">
              <b>{{ c.weekPoints }}</b>
              <small>{{ 'clan.weekPoints' | t }}</small>
              @if (c.rank) {
                <em>#{{ c.rank }}</em>
              }
            </div>
          </header>

          <div class="chest-track">
            <div class="ct-bar"><span class="ct-fill" [style.width.%]="chestPct(c)"></span></div>
            @for (t of c.chestTiers; track t.min; let i = $index) {
              <span class="ct-mark" [class.got]="c.weekPoints >= t.min" [style.left.%]="markPct(c, t.min)">
                <app-icon name="chest" />
                <small>{{ t.min }}</small>
              </span>
            }
          </div>
          <p class="ct-hint">{{ chestHint(c) }} · {{ 'clan.weekEnds' | t: { left: left(c.weekEndsAt) } }}</p>

          <nav class="tabs">
            <button [class.on]="tab() === 'members'" (click)="setTab('members')">
              {{ 'clan.members' | t }}
              @if (c.requests.length) {
                <span class="dot">{{ c.requests.length }}</span>
              }
            </button>
            <button [class.on]="tab() === 'chat'" (click)="setTab('chat')">{{ 'clan.chat' | t }}</button>
            <button [class.on]="tab() === 'ranking'" (click)="setTab('ranking')">{{ 'clan.ranking' | t }}</button>
            @if (c.myRole === 'leader') {
              <button [class.on]="tab() === 'settings'" (click)="setTab('settings')">{{ 'clan.settings' | t }}</button>
            }
          </nav>

          <div class="tab-body">
          @switch (tab()) {
            @case ('members') {
              @if (c.requests.length) {
                <h3>{{ 'clan.requests' | t }}</h3>
                <ul class="rows">
                  @for (r of c.requests; track r.id) {
                    <li>
                      <button class="who" (click)="community.openCard(r.id)"><app-face [value]="r.avatar" /></button>
                      <span class="nm"><b>{{ r.username }}</b><small>{{ 'rw.lv' | t: { n: r.level } }}</small></span>
                      <button class="chunky green sm" [disabled]="busy()" (click)="answer(r.id, true)">{{ 'clan.accept' | t }}</button>
                      <button class="chunky grey sm" [disabled]="busy()" (click)="answer(r.id, false)">{{ 'clan.reject' | t }}</button>
                    </li>
                  }
                </ul>
                <h3>{{ 'clan.members' | t }}</h3>
              }
              @if (pendingAct(); as pa) {
                <div class="confirm" [class.gold]="pa.a === 'leader'">
                  <span>{{ (pa.a === 'leader' ? 'clan.confirmLeader' : 'clan.confirmKick') | t: { name: pa.m.username } }}</span>
                  <button class="chunky grey sm" (click)="pendingAct.set(null)">{{ 'clan.cancel' | t }}</button>
                  <button class="chunky sm" [class.gold]="pa.a === 'leader'" [class.red]="pa.a === 'kick'" [disabled]="busy()" (click)="act(pa.a, pa.m)">{{ 'clan.act.' + pa.a | t }}</button>
                </div>
              }
              <ul class="rows">
                @for (m of c.members; track m.id; let mi = $index) {
                  <li [class.me]="m.id === myId()">
                    <button class="who" (click)="community.openCard(m.id)">
                      <app-face [value]="m.avatar" />
                      <span class="on-dot" [class.on]="m.online"></span>
                    </button>
                    <span class="nm"><b>{{ m.username }}</b><small>{{ 'rw.lv' | t: { n: m.level } }}</small></span>
                    <span class="role" [class]="'role ' + m.role">{{ 'clan.role.' + m.role | t }}</span>
                    <span class="pts" [title]="'clan.weekPoints' | t">{{ m.weekPoints }}</span>
                    @if (actions(c, m).length) {
                      <span class="more-wrap">
                        <button class="more" (click)="$event.stopPropagation(); menu.set(menu() === m.id ? null : m.id)">⋯</button>
                        @if (menu() === m.id) {
                          <span class="acts" [class.up]="mi > 2 && mi >= c.members.length - 3" (click)="$event.stopPropagation()">
                            @for (a of actions(c, m); track a) {
                              <button [class.danger]="a === 'kick'" (click)="ask(a, m)">{{ 'clan.act.' + a | t }}</button>
                            }
                          </span>
                        }
                      </span>
                    } @else {
                      <span class="more-wrap"></span>
                    }
                  </li>
                }
              </ul>
              @if (confirmLeave()) {
                <div class="confirm">
                  <span>{{ (c.members.length === 1 ? 'clan.leaveLast' : 'clan.leaveConfirm') | t }}</span>
                  <button class="chunky grey sm" (click)="confirmLeave.set(false)">{{ 'clan.cancel' | t }}</button>
                  <button class="chunky red sm" [disabled]="busy()" (click)="leave()">{{ 'clan.leave' | t }}</button>
                </div>
              } @else {
                <button class="link-danger" (click)="confirmLeave.set(true)">{{ 'clan.leave' | t }}</button>
              }
            }

            @case ('chat') {
              <div class="chat" #chatBox>
                @for (l of clans.lines(); track l.id) {
                  @if (l.kind === 'chat') {
                    <div class="line" [class.mine]="l.userId === myId()">
                      <app-face [value]="l.avatar" />
                      <span class="bubble"><b>{{ l.name }}</b>{{ l.text }}</span>
                    </div>
                  } @else {
                    <div class="sys">{{ 'clan.sys.' + l.kind | t: { name: l.name } }}</div>
                  }
                } @empty {
                  <p class="empty">{{ 'clan.chatEmpty' | t }}</p>
                }
              </div>
              <form class="send" (submit)="$event.preventDefault(); send()">
                <input [(ngModel)]="draft" name="draft" maxlength="200" [placeholder]="'clan.chatPlaceholder' | t" autocomplete="off" />
                <button class="chunky gold sm" [disabled]="!draft.trim()">{{ 'clan.send' | t }}</button>
              </form>
              @if (clans.chatError()) {
                <p class="error">{{ clans.chatError() }}</p>
              }
            }

            @case ('ranking') {
              <ol class="rank">
                @for (r of ranking(); track r.id) {
                  <li [class.me]="r.id === c.id" [style.--c]="r.color">
                    <span class="pos">{{ r.rank }}</span>
                    <app-clan-crest [badge]="r.badge" [color]="r.color" [size]="46" />
                    <span class="nm"><b>{{ r.name }} <em>[{{ r.tag }}]</em></b><small>{{ r.members }}/{{ r.maxMembers }}</small></span>
                    <span class="pts">{{ r.weekPoints }}</span>
                  </li>
                } @empty {
                  <p class="empty">{{ 'clan.rankEmpty' | t }}</p>
                }
              </ol>
            }

            @case ('settings') {
              <div class="form">
                <label>{{ 'clan.description' | t }}<textarea [(ngModel)]="form.description" name="d" maxlength="160" rows="2"></textarea></label>
                <div class="pick">
                  <span class="lbl">{{ 'clan.badge' | t }}</span>
                  <div class="badge-field locked">
                    <app-clan-crest [badge]="form.badge" [color]="form.color" [size]="60" />
                    <span>{{ 'clan.badgeLocked' | t }}</span>
                    <app-icon name="lock" />
                  </div>
                </div>
                <div class="row2">
                  <label class="tog"><input type="checkbox" [(ngModel)]="form.open" name="o" /> {{ 'clan.openHint' | t }}</label>
                  <span class="stepper">
                    <span class="lbl">{{ 'clan.minLevel' | t }}</span>
                    <button (click)="step(-1)"><app-icon name="minus" /></button>
                    <b>{{ form.minLevel }}</b>
                    <button (click)="step(1)"><app-icon name="plus" /></button>
                  </span>
                </div>
                <button class="chunky gold big" [disabled]="busy()" (click)="save()">{{ 'clan.save' | t }}</button>
                <div class="handover">
                  <span class="lbl"><app-icon name="crown" /> {{ 'clan.handover' | t }}</span>
                  <p>{{ 'clan.handoverHint' | t }}</p>
                  <div class="ho-row">
                    <span class="heir-dd">
                      <button class="heir-btn" [class.open]="heirOpen()" (click)="$event.stopPropagation(); heirOpen.set(!heirOpen())">
                        @if (heirOf(c); as h) {
                          <app-face [value]="h.avatar" /> <b>{{ h.username }}</b> <small>{{ 'clan.role.' + h.role | t }}</small>
                        } @else {
                          <span class="ph">{{ 'clan.pickMember' | t }}</span>
                        }
                        <span class="chev">▾</span>
                      </button>
                      @if (heirOpen()) {
                        <span class="heir-menu" (click)="$event.stopPropagation()">
                          @for (m of c.members; track m.id) {
                            @if (m.id !== myId()) {
                              <button [class.on]="heir === m.id" (click)="heir = m.id; heirOpen.set(false)">
                                <app-face [value]="m.avatar" /> <b>{{ m.username }}</b> <small>{{ 'rw.lv' | t: { n: m.level } }} · {{ 'clan.role.' + m.role | t }}</small>
                              </button>
                            }
                          }
                        </span>
                      }
                    </span>
                    <button class="chunky sm gold" [disabled]="busy() || heir === null" (click)="askHeir(c)">{{ 'clan.act.leader' | t }}</button>
                  </div>
                </div>
              </div>
            }
          }
          </div>
        } @else {
          <nav class="tabs">
            <button [class.on]="tab() === 'find'" (click)="setTab('find')">{{ 'clan.find' | t }}</button>
            <button [class.on]="tab() === 'create'" (click)="setTab('create')">{{ 'clan.create' | t }}</button>
            <button [class.on]="tab() === 'ranking'" (click)="setTab('ranking')">{{ 'clan.ranking' | t }}</button>
          </nav>

          <div class="tab-body">
          @switch (tab()) {
            @case ('find') {
              <p class="intro">{{ 'clan.intro' | t }}</p>
              <form class="search" (submit)="$event.preventDefault(); search()">
                <input [(ngModel)]="query" name="q" maxlength="20" [placeholder]="'clan.searchPlaceholder' | t" autocomplete="off" />
                <button class="chunky gold sm">{{ 'clan.search' | t }}</button>
              </form>
              <ul class="rows clans">
                @for (k of list()?.clans ?? []; track k.id) {
                  <li [style.--c]="k.color">
                    <app-clan-crest [badge]="k.badge" [color]="k.color" [size]="50" />
                    <span class="nm">
                      <b>{{ k.name }} <em>[{{ k.tag }}]</em></b>
                      <small class="ldr"><app-icon name="crown" /> {{ k.leader || '—' }}</small>
                    </span>
                    <span class="count" [class.full]="k.members >= k.maxMembers"><app-icon name="friends" /> <b>{{ k.members }}</b>/{{ k.maxMembers }}</span>
                    @switch (joinState(k)) {
                      @case ('full') {
                        <span class="state">{{ 'clan.full' | t }}</span>
                      }
                      @case ('level') {
                        <span class="state">{{ 'clan.minLevelShort' | t: { n: k.minLevel } }}</span>
                      }
                      @case ('requested') {
                        <button class="chunky grey sm" [disabled]="busy()" (click)="cancel(k)">{{ 'clan.requested' | t }}</button>
                      }
                      @default {
                        <button class="chunky green sm" [disabled]="busy()" (click)="join(k)">{{ (k.open ? 'clan.join' : 'clan.ask') | t }}</button>
                      }
                    }
                  </li>
                } @empty {
                  <p class="empty">{{ (list() ? 'clan.none' : 'clan.loading') | t }}</p>
                }
              </ul>
            }

            @case ('create') {
              <div class="form">
                <div class="row2">
                  <label>{{ 'clan.name' | t }}<input [(ngModel)]="form.name" name="n" maxlength="20" autocomplete="off" /></label>
                  <label class="tag">{{ 'clan.tag' | t }}<input [(ngModel)]="form.tag" name="t" maxlength="4" autocomplete="off" (input)="form.tag = form.tag.toUpperCase()" /></label>
                </div>
                <label>{{ 'clan.description' | t }}<textarea [(ngModel)]="form.description" name="d" maxlength="160" rows="2"></textarea></label>
                <div class="pick">
                  <span class="lbl">{{ 'clan.badge' | t }}</span>
                  <button class="badge-field" (click)="openBadges()">
                    <app-clan-crest [badge]="form.badge" [color]="form.color" [size]="60" />
                    <span>{{ 'clan.pickBadge' | t }}</span>
                    <app-icon name="arrow-right" />
                  </button>
                </div>
                <div class="pick">
                  <span class="lbl">{{ 'clan.color' | t }}</span>
                  <div class="colors">
                    @for (col of colors; track col) {
                      <button [class.on]="form.color === col" [style.background]="col" (click)="form.color = col"></button>
                    }
                  </div>
                </div>
                <div class="row2">
                  <label class="tog"><input type="checkbox" [(ngModel)]="form.open" name="o" /> {{ 'clan.openHint' | t }}</label>
                  <span class="stepper">
                    <span class="lbl">{{ 'clan.minLevel' | t }}</span>
                    <button (click)="step(-1)"><app-icon name="minus" /></button>
                    <b>{{ form.minLevel }}</b>
                    <button (click)="step(1)"><app-icon name="plus" /></button>
                  </span>
                </div>
                <p class="id-note">{{ 'clan.identityNote' | t }}</p>
                <div class="preview" [style.--c]="form.color">
                  <app-clan-crest [badge]="form.badge" [color]="form.color" [size]="72" />
                  <b>{{ form.name || ('clan.name' | t) }} <em>[{{ form.tag || 'TAG' }}]</em></b>
                </div>
                <button class="chunky gold big" [disabled]="busy() || !form.name.trim() || form.tag.length < 2" (click)="create()">
                  {{ 'clan.createFor' | t }} {{ list()?.createCost ?? 300 }} <app-icon name="coin" />
                </button>
              </div>
            }

            @case ('ranking') {
              <ol class="rank">
                @for (r of ranking(); track r.id) {
                  <li [style.--c]="r.color">
                    <span class="pos">{{ r.rank }}</span>
                    <app-clan-crest [badge]="r.badge" [color]="r.color" [size]="46" />
                    <span class="nm"><b>{{ r.name }} <em>[{{ r.tag }}]</em></b><small>{{ r.members }}/{{ r.maxMembers }}</small></span>
                    <span class="pts">{{ r.weekPoints }}</span>
                  </li>
                } @empty {
                  <p class="empty">{{ 'clan.rankEmpty' | t }}</p>
                }
              </ol>
            }
          }
          </div>
        }

        @if (error()) {
          <p class="error">{{ error() }}</p>
        }
        @if (notice()) {
          <p class="notice">{{ notice() }}</p>
        }
      </div>
      @if (badgeOpen()) {
        <div class="backdrop bw-veil" (click)="$event.stopPropagation(); badgeOpen.set(false)">
          <div class="panel-box bw" (click)="$event.stopPropagation()">
            <button class="close" (click)="$event.stopPropagation(); badgeOpen.set(false)" [attr.aria-label]="'common.close' | t"><app-icon name="close" /></button>
            <h2 class="title">{{ 'clan.badgeTitle' | t }}</h2>
            <div class="bw-body">
              <div class="bw-stage" [style.--c]="form.color">
                <app-clan-crest [badge]="pending()" [color]="form.color" [size]="190" />
                <b class="bw-name">{{ form.name || ('clan.name' | t) }} <em>[{{ form.tag || 'TAG' }}]</em></b>
                <div class="colors">
                  @for (col of colors; track col) {
                    <button [class.on]="form.color === col" [style.background]="col" (click)="form.color = col"></button>
                  }
                </div>
                <button class="chunky gold big" (click)="$event.stopPropagation(); useBadge()">{{ 'clan.useBadge' | t }}</button>
              </div>
              <div class="bw-grid">
                @for (b of badges; track b) {
                  <button [class.on]="pending() === b" [class.cur]="form.badge === b" [style.--c]="form.color" (click)="pending.set(b)" (dblclick)="$event.stopPropagation(); pending.set(b); useBadge()">
                    <app-clan-crest [badge]="b" [color]="pending() === b ? form.color : null" [size]="70" />
                  </button>
                }
              </div>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    MODAL_STYLES,
    `
      .panel-box { display: flex; flex-direction: column; gap: 12px; }
      /* Fixed size whatever the tab: only the tab's own content scrolls (30 members fit fine). */
      .panel-box.cm { height: min(calc(calc(var(--vh) * 100) - 32px), 740px); overflow: hidden; }
      .tab-body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 10px; padding: 2px 6px 8px 2px; margin-right: -6px; }
      .tab-body > .rows, .tab-body > .form { flex: none; }
      /* Short (phone) screens: same fixed window, but the header scrolls away with the list so more rows fit. */
      @container app (max-height: 700px) { .panel-box.cm { overflow-y: auto; } .tab-body { flex: none; overflow: visible; } }
      .count { flex: none; display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 99px; background: rgba(0, 0, 0, 0.3); font-size: 14px; font-weight: 800; color: var(--text-dim); font-variant-numeric: tabular-nums; b { color: #fff; font-size: 16px; } app-icon { font-size: 18px; } }
      .count.full { color: #fda4af; b { color: #fda4af; } }
      .ldr { display: inline-flex; align-items: center; gap: 4px; color: #fde68a !important; font-weight: 700; app-icon { font-size: 13px; } }
      .acts.up { top: auto; bottom: 34px; }
      .confirm.gold { background: rgba(251, 191, 36, 0.14); }
      .handover { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; padding: 12px; border-radius: 14px; background: rgba(251, 191, 36, 0.08); border: 2px dashed rgba(251, 191, 36, 0.3); p { margin: 0; font-size: 12px; color: var(--text-dim); } }
      .ho-row { display: flex; gap: 8px; align-items: center; }
      .confirm { color: var(--text); }
      .heir-dd { position: relative; flex: 1; min-width: 0; }
      .heir-btn, .heir-menu button { width: 100%; display: flex; align-items: center; gap: 8px; padding: 7px 12px; border: 2px solid rgba(255, 255, 255, 0.14); border-radius: 12px; background: #161a45; color: var(--text); font: inherit; text-align: left; cursor: pointer; app-face { font-size: 22px; line-height: 1; } b { font-weight: 900; } small { color: var(--text-dim); font-size: 11px; } }
      .heir-btn .ph { flex: 1; color: var(--text-dim); font-weight: 700; }
      .heir-btn b { flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .heir-btn small { flex: 1; }
      .heir-btn .chev { transition: transform 0.15s; }
      .heir-btn.open .chev { transform: rotate(180deg); }
      .heir-menu { position: absolute; left: 0; right: 0; bottom: calc(100% + 6px); z-index: 6; display: flex; flex-direction: column; gap: 3px; max-height: 240px; overflow-y: auto; padding: 6px; border-radius: 14px; background: #262c6b; box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55); }
      .heir-menu button { border-color: transparent; background: none; padding: 6px 10px; }
      .heir-menu button:hover, .heir-menu button.on { background: rgba(255, 255, 255, 0.1); }
      .title { margin-bottom: 0; display: flex; align-items: center; justify-content: center; gap: 10px; }
      .title .t-ico { margin: -14px 0; filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.4)); }
      .badge-field.locked { cursor: default; opacity: 0.92; span { font-size: 13px; font-weight: 700; color: var(--text-dim); } }
      .badge-field.locked:hover { background: rgba(255, 255, 255, 0.06); border-color: rgba(255, 255, 255, 0.14); }
      .id-note { margin: -4px 0 0; font-size: 12px; color: #fcd34d; text-align: center; }
      h3 { margin: 6px 0 0; font-size: 14px; letter-spacing: 0.5px; color: var(--text-dim); }
      em { font-style: normal; color: var(--c, #fbbf24); }
      .hero { display: flex; align-items: center; gap: 14px; padding: 12px; border-radius: 18px; background: linear-gradient(135deg, color-mix(in srgb, var(--c) 30%, transparent), rgba(255, 255, 255, 0.04)); border: 2px solid color-mix(in srgb, var(--c) 45%, transparent); }
      .h-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; strong { font-size: 20px; font-weight: 900; } small { color: var(--text-dim); font-size: 12px; } }
      .meta { display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; font-weight: 700; app-icon { font-size: 14px; } }
      .h-week { flex: none; display: flex; flex-direction: column; align-items: center; b { font-size: 26px; font-weight: 900; color: #fde68a; } small { font-size: 11px; color: var(--text-dim); } em { font-weight: 900; } }
      .chest-track { position: relative; height: 34px; margin: 4px 14px 0 4px; }
      .ct-bar { position: absolute; left: 0; right: 0; top: 12px; height: 10px; border-radius: 99px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
      .ct-fill { position: absolute; inset: 0 auto 0 0; background: linear-gradient(90deg, #fbbf24, #f97316); border-radius: 99px; transition: width 0.6s; }
      .ct-mark { position: absolute; top: 0; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; font-size: 22px; line-height: 1; filter: grayscale(1) brightness(0.7); small { font-size: 10px; font-weight: 800; color: var(--text-dim); } }
      .ct-mark.got { filter: none; }
      .ct-hint { margin: 0; text-align: center; font-size: 12px; color: var(--text-dim); }
      .tabs { display: flex; gap: 6px; padding: 4px; border-radius: 14px; background: rgba(0, 0, 0, 0.25); }
      .tabs button { flex: 1; position: relative; padding: 9px 6px; border: none; border-radius: 10px; background: none; color: var(--text-dim); font-weight: 900; font-size: 14px; cursor: pointer; }
      .tabs button.on { background: rgba(255, 255, 255, 0.12); color: var(--text); }
      .dot { position: absolute; top: 2px; right: 8px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 99px; font-size: 11px; line-height: 18px; background: #ef4444; color: #fff; }
      .rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
      .rows li { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 14px; background: rgba(255, 255, 255, 0.05); }
      .rows li.me { background: rgba(251, 191, 36, 0.12); }
      .who { position: relative; flex: none; width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%; background: rgba(255, 255, 255, 0.08); font-size: 30px; line-height: 40px; cursor: pointer; }
      .on-dot { position: absolute; right: -1px; bottom: -1px; width: 12px; height: 12px; border-radius: 50%; background: #64748b; border: 2px solid #121637; }
      .on-dot.on { background: #22c55e; }
      .nm { flex: 1; min-width: 0; display: flex; flex-direction: column; b { font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } small { font-size: 11px; color: var(--text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } }
      .role { flex: none; padding: 2px 8px; border-radius: 99px; font-size: 11px; font-weight: 900; background: rgba(255, 255, 255, 0.1); }
      .role.leader { background: #fbbf24; color: #3b1d00; }
      .role.officer { background: #818cf8; color: #fff; }
      .pts { flex: none; min-width: 48px; text-align: right; font-weight: 900; color: #fde68a; font-variant-numeric: tabular-nums; }
      .more-wrap { position: relative; flex: none; width: 30px; }
      .more { width: 30px; height: 30px; border: none; border-radius: 8px; background: rgba(255, 255, 255, 0.08); color: var(--text); font-weight: 900; cursor: pointer; }
      .acts { position: absolute; right: 0; top: 34px; z-index: 5; display: flex; flex-direction: column; min-width: 150px; padding: 6px; border-radius: 12px; background: #262c6b; box-shadow: 0 10px 24px rgba(0, 0, 0, 0.5); }
      .acts button { padding: 8px 10px; border: none; border-radius: 8px; background: none; color: var(--text); text-align: left; font-weight: 700; cursor: pointer; }
      .acts button:hover { background: rgba(255, 255, 255, 0.1); }
      .acts .danger { color: #fda4af; }
      .chunky { padding: 9px 16px; color: #fff; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; justify-content: center; }
      .chunky.sm { padding: 7px 12px; font-size: 13px; }
      .chunky.big { padding: 12px 18px; font-size: 17px; }
      .chunky.gold { color: #3b1d00; }
      .grey { background: linear-gradient(180deg, #64748b, #475569); }
      .red { background: linear-gradient(180deg, #f87171, #dc2626); }
      .link-danger { align-self: center; border: none; background: none; color: #fda4af; font-weight: 700; text-decoration: underline; cursor: pointer; }
      .confirm { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: center; padding: 10px; border-radius: 12px; background: rgba(244, 63, 94, 0.12); font-size: 13px; font-weight: 700; }
      .chat { display: flex; flex-direction: column; gap: 6px; height: 300px; overflow-y: auto; padding: 8px; border-radius: 14px; background: rgba(0, 0, 0, 0.25); }
      .line { display: flex; align-items: flex-end; gap: 6px; app-face { flex: none; font-size: 24px; line-height: 1; } }
      .line.mine { flex-direction: row-reverse; .bubble { background: rgba(251, 191, 36, 0.2); } }
      .bubble { max-width: 75%; padding: 6px 10px; border-radius: 12px; background: rgba(255, 255, 255, 0.08); font-size: 13px; overflow-wrap: anywhere; b { display: block; font-size: 11px; color: var(--text-dim); } }
      .sys { align-self: center; padding: 3px 10px; border-radius: 99px; font-size: 11px; font-weight: 700; color: var(--text-dim); background: rgba(255, 255, 255, 0.05); }
      .send, .search { display: flex; gap: 8px; }
      input, textarea { width: 100%; padding: 10px 12px; border-radius: 12px; border: 2px solid rgba(255, 255, 255, 0.12); background: rgba(0, 0, 0, 0.3); color: var(--text); font: inherit; resize: none; }
      .empty, .intro { margin: 8px 0; text-align: center; color: var(--text-dim); font-size: 13px; }
      .facts { flex: none; display: flex; flex-direction: column; align-items: flex-end; font-size: 11px; font-weight: 700; color: var(--text-dim); app-icon { font-size: 13px; } }
      .state { flex: none; font-size: 12px; font-weight: 800; color: var(--text-dim); }
      .rank { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
      .rank li { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 14px; background: rgba(255, 255, 255, 0.05); }
      .rank li.me { background: rgba(251, 191, 36, 0.14); }
      .pos { flex: none; width: 26px; text-align: center; font-weight: 900; font-size: 16px; }
      .form { display: flex; flex-direction: column; gap: 10px; label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 800; color: var(--text-dim); flex: 1; } }
      .row2 { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
      .form label.tag { flex: 0 0 110px; input { text-transform: uppercase; } }
      .lbl { font-size: 12px; font-weight: 800; color: var(--text-dim); }
      .pick { display: flex; flex-direction: column; gap: 6px; }
      .badge-field { display: flex; align-items: center; gap: 12px; padding: 6px 14px 6px 8px; border-radius: 16px; border: 2px solid rgba(255, 255, 255, 0.14); background: rgba(255, 255, 255, 0.06); color: var(--text); font: inherit; font-weight: 900; font-size: 15px; cursor: pointer; text-align: left; transition: background 0.15s, border-color 0.15s; }
      .badge-field span { flex: 1; }
      .badge-field:hover { background: rgba(255, 255, 255, 0.1); border-color: rgba(255, 255, 255, 0.3); }
      .bw-veil { z-index: 60; }
      .bw { --w: 900px; display: flex; flex-direction: column; gap: 10px; overflow: hidden; }
      .bw-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 16px; }
      .bw-stage { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 14px; border-radius: 20px; background: radial-gradient(circle at 50% 38%, color-mix(in srgb, var(--c) 35%, #1d2257), #10143a 75%); border: 2px solid color-mix(in srgb, var(--c) 45%, transparent); overflow: hidden; }
      .bw-stage app-clan-crest { animation: crest-in 0.25s ease-out; }
      .bw-name { position: relative; font-size: 18px; font-weight: 900; text-align: center; }
      .bw-stage .colors { position: relative; justify-content: center; }
      .bw-stage .colors button { width: 26px; height: 26px; }
      .bw-stage .chunky { position: relative; align-self: stretch; }
      .bw-grid { min-height: 0; max-height: calc(calc(var(--vh) * 100) - 150px); overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(86px, 1fr)); gap: 8px; padding: 4px 6px 4px 2px; align-content: start; }
      .bw-grid button { position: relative; display: grid; place-items: center; aspect-ratio: 1; padding: 0; border-radius: 16px; border: 2px solid transparent; background: rgba(255, 255, 255, 0.05); cursor: pointer; transition: transform 0.12s, background 0.15s, border-color 0.15s; }
      .bw-grid button:hover { transform: translateY(-2px); background: rgba(255, 255, 255, 0.1); }
      .bw-grid button.on { border-color: #fde68a; background: color-mix(in srgb, var(--c) 28%, transparent); box-shadow: 0 0 0 3px rgba(253, 230, 138, 0.25); }
      .bw-grid button.cur::after { content: '✓'; position: absolute; top: 4px; right: 6px; width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50%; font-size: 12px; font-weight: 900; color: #052e16; background: #4ade80; }
      @keyframes crest-in { from { transform: scale(0.8); opacity: 0.4; } }
      @container app (max-height: 700px) { .bw-body { grid-template-columns: 240px minmax(0, 1fr); } }
      .colors { display: flex; flex-wrap: wrap; gap: 8px; }
      .colors button { width: 30px; height: 30px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; }
      .colors button.on { border-color: #fff; box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.4); }
      .form label.tog { flex-direction: row; align-items: center; gap: 8px; color: var(--text); font-size: 13px; input { width: 20px; height: 20px; flex: none; } }
      .stepper { display: inline-flex; align-items: center; gap: 8px; button { width: 34px; height: 34px; display: grid; place-items: center; border: none; background: none; font-size: 24px; line-height: 0; cursor: pointer; transition: transform 0.1s; } button:active { transform: scale(0.9); } b { min-width: 28px; text-align: center; font-size: 18px; font-weight: 900; } }
      .preview { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 10px; border-radius: 14px; background: rgba(255, 255, 255, 0.04); b { font-size: 18px; font-weight: 900; } }
      .chest-ready { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 16px; background: linear-gradient(135deg, rgba(251, 191, 36, 0.25), rgba(249, 115, 22, 0.15)); border: 2px solid rgba(251, 191, 36, 0.55); animation: glow 1.4s ease-in-out infinite alternate; }
      .c-ico { font-size: 40px; line-height: 0; }
      .c-txt { flex: 1; display: flex; flex-direction: column; strong { font-weight: 900; } small { font-size: 12px; color: var(--text-dim); } }
      .notice { margin: 0; text-align: center; color: #bbf7d0; font-size: 13px; font-weight: 700; }
      @keyframes glow { to { box-shadow: 0 0 22px rgba(251, 191, 36, 0.45); } }
      @container app (max-width: 520px) { .facts { display: none; } .h-week b { font-size: 20px; } }
    `,
  ],
})
export class ClanModalComponent implements OnInit, OnDestroy {
  @Output() closed = new EventEmitter<void>();
  @ViewChild('chatBox') chatBox?: ElementRef<HTMLElement>;

  readonly clans = inject(ClanService);
  readonly community = inject(CommunityService);
  private auth = inject(AuthService);
  private shortfall = inject(ShortfallService);
  private sound = inject(SoundService);

  readonly badges = BADGES;
  readonly colors = COLORS;
  readonly tab = signal<Tab>('find');
  /** The clan can arrive after the window opened (e.g. from a notification): show the matching tabs. */
  private readonly syncTab = effect(
    () => {
      const inClan = !!this.clans.clan();
      untracked(() => {
        const t = this.tab();
        if (inClan && (t === 'find' || t === 'create')) this.setTab('members');
        else if (!inClan && t !== 'find' && t !== 'create' && t !== 'ranking') this.setTab('find');
      });
    },
    { allowSignalWrites: true },
  );
  readonly list = signal<ClanList | null>(null);
  readonly ranking = signal<ClanSummary[]>([]);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly menu = signal<number | null>(null);
  readonly confirmLeave = signal(false);
  /** Badge window: open, and the crest looked at before it is taken. */
  readonly badgeOpen = signal(false);
  readonly pending = signal<string>(BADGES[0]);
  readonly myId = computed(() => this.auth.user()?.id ?? 0);
  query = '';
  draft = '';
  form: ClanCreate = { name: '', tag: '', badge: BADGES[0], color: COLORS[0], description: '', open: true, minLevel: 5 };

  constructor() {
    // New chat lines: keep the view at the bottom.
    effect(() => {
      this.clans.lines();
      if (this.tab() === 'chat') setTimeout(() => this.scrollChat());
    });
  }

  ngOnInit(): void {
    this.clans.refresh();
    this.clans.openChat();
    const c = this.clans.clan();
    this.setTab(c ? 'members' : 'find');
  }

  ngOnDestroy(): void {
    this.clans.closeChat();
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    this.error.set(null);
    this.notice.set(null);
    this.confirmLeave.set(false);
    if (t === 'find' || t === 'create') {
      if (!this.list()) this.search();
    }
    if (t === 'ranking') this.clans.week().subscribe({ next: (r) => this.ranking.set(r.clans), error: (e) => this.error.set(errorMessage(e)) });
    if (t === 'settings') {
      const c = this.clans.clan();
      if (c) this.form = { ...this.form, description: c.description, open: c.open, minLevel: Math.max(5, c.minLevel), badge: c.badge, color: c.color };
    }
    if (t === 'chat') setTimeout(() => this.scrollChat());
  }

  search(): void {
    this.clans.list(this.query.trim()).subscribe({ next: (r) => this.list.set(r), error: (e) => this.error.set(errorMessage(e)) });
  }

  joinState(k: ClanSummary): 'full' | 'level' | 'requested' | 'join' {
    if (this.list()?.requested.includes(k.id)) return 'requested';
    if (k.members >= k.maxMembers) return 'full';
    if ((this.auth.user()?.level ?? 1) < k.minLevel) return 'level';
    return 'join';
  }

  async join(k: ClanSummary): Promise<void> {
    await this.run(async () => {
      const r = await this.clans.join(k.id);
      if (r.requested) {
        this.notice.set(translate('clan.requestSent', { name: k.name }));
        this.search();
      } else {
        this.sound.win();
        this.setTab('members');
      }
    });
  }

  async cancel(k: ClanSummary): Promise<void> {
    await this.run(async () => {
      await this.clans.cancelRequest(k.id);
      this.search();
    });
  }

  async create(): Promise<void> {
    const cost = this.list()?.createCost ?? 300;
    if (!this.shortfall.check({ currency: 'coins', price: cost, onRetry: () => void this.create() })) return;
    await this.run(async () => {
      await this.clans.create({ ...this.form, name: this.form.name.trim(), tag: this.form.tag.trim() });
      this.sound.win();
      this.setTab('members');
    });
  }

  async save(): Promise<void> {
    await this.run(async () => {
      await this.clans.saveSettings({ description: this.form.description, open: this.form.open, minLevel: this.form.minLevel });
      this.notice.set(translate('clan.saved'));
    });
  }

  async answer(userId: number, accept: boolean): Promise<void> {
    await this.run(() => this.clans.answer(userId, accept));
  }

  /** What I may do to this member. */
  actions(c: MyClan, m: ClanMemberView): ('promote' | 'demote' | 'leader' | 'kick')[] {
    if (m.id === this.myId() || !c.myRole) return [];
    if (c.myRole === 'leader') {
      if (m.role === 'member') return ['promote', 'leader', 'kick'];
      if (m.role === 'officer') return ['demote', 'leader', 'kick'];
    }
    if (c.myRole === 'officer' && m.role === 'member') return ['kick'];
    return [];
  }

  /** Hand-over and kick ask first; promote/demote go straight through. */
  readonly pendingAct = signal<{ a: 'leader' | 'kick'; m: ClanMemberView } | null>(null);
  /** Settings tab: who gets the lead. */
  heir: number | null = null;
  readonly heirOpen = signal(false);

  heirOf(c: MyClan): ClanMemberView | null {
    return c.members.find((m) => m.id === this.heir) ?? null;
  }

  ask(a: 'promote' | 'demote' | 'leader' | 'kick', m: ClanMemberView): void {
    this.menu.set(null);
    if (a === 'leader' || a === 'kick') this.pendingAct.set({ a, m });
    else void this.act(a, m);
  }

  askHeir(c: MyClan): void {
    const m = c.members.find((x) => x.id === this.heir);
    if (!m) return;
    this.setTab('members');
    this.pendingAct.set({ a: 'leader', m });
  }

  async act(a: 'promote' | 'demote' | 'leader' | 'kick', m: ClanMemberView): Promise<void> {
    this.menu.set(null);
    this.pendingAct.set(null);
    this.heir = null;
    await this.run(async () => {
      if (a === 'kick') await this.clans.kick(m.id);
      else await this.clans.setRole(m.id, (a === 'promote' ? 'officer' : a === 'demote' ? 'member' : 'leader') as ClanRole);
      if (a === 'leader') this.setTab('members');
    });
  }

  async leave(): Promise<void> {
    await this.run(async () => {
      await this.clans.leave();
      this.list.set(null);
      this.setTab('find');
    });
  }

  async claim(): Promise<void> {
    await this.run(async () => {
      const r = await this.clans.claimChest();
      this.sound.win();
      this.auth.refresh();
      this.notice.set(translate('clan.chestClaimed', { n: r.coins }));
    });
  }

  async send(): Promise<void> {
    const text = this.draft.trim();
    if (!text) return;
    if (await this.clans.send(text)) this.draft = '';
  }

  openBadges(): void {
    this.pending.set(BADGES.includes(this.form.badge) ? this.form.badge : BADGES[0]);
    this.badgeOpen.set(true);
  }

  useBadge(): void {
    this.form.badge = this.pending();
    this.badgeOpen.set(false);
  }

  step(d: number): void {
    this.form.minLevel = Math.min(50, Math.max(5, this.form.minLevel + d));
  }

  chestPct(c: MyClan): number {
    const max = c.chestTiers[c.chestTiers.length - 1]?.min ?? 1;
    return Math.min(100, (100 * c.weekPoints) / max);
  }

  markPct(c: MyClan, min: number): number {
    const max = c.chestTiers[c.chestTiers.length - 1]?.min ?? 1;
    return (100 * min) / max;
  }

  chestHint(c: MyClan): string {
    const next = c.chestTiers.find((t) => c.weekPoints < t.min);
    if (!next) return translate('clan.chestMax');
    return translate('clan.chestNext', { pts: next.min - c.weekPoints, coins: next.coins });
  }

  left(at: number): string {
    const ms = Math.max(0, at - Date.now());
    const d = Math.floor(ms / 86_400_000);
    const h = Math.floor((ms % 86_400_000) / 3_600_000);
    return d > 0 ? translate('clan.leftDH', { d, h }) : translate('clan.leftH', { h: Math.max(1, h) });
  }

  private scrollChat(): void {
    const el = this.chatBox?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }

  private async run(fn: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await fn();
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}

import { Component, EventEmitter, HostListener, Injector, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { Router } from '@angular/router';
import { AppConsts } from '@shared/AppConsts';
import { AppComponentBase } from '@shared/common/app-component-base';
import { GetAccountForViewDto } from '@shared/service-proxies/service-proxies';

@Component({
  selector: 'app-account-card',
  templateUrl: './account-card.component.html',
  styleUrls: ['./account-card.component.scss']
})
export class AccountCardComponent extends AppComponentBase implements OnInit, OnChanges {
  @Input('account') account: GetAccountForViewDto;
  @Input('cardsViewMode') cardsViewMode: boolean;
  @Input('isHost') isHost: boolean;
  @Input('FromLandingPage') FromLandingPage: boolean;
  @Input() fromMarketplace;
  @Input() loginTenaneSsin;
  @Input() spreadsheetSelected: boolean | null = null;
@Output() spreadsheetSelectedChange = new EventEmitter<boolean>();

  @Output() deleteMe: EventEmitter<boolean> = new EventEmitter<boolean>();
  @Output() disconnectMe: EventEmitter<{ account: GetAccountForViewDto; relation: any }> = new EventEmitter();
  @Output() _createRelation: EventEmitter<any> = new EventEmitter<any>();

  isRecordOwner: boolean;
  attachmentBaseUrl: string = AppConsts.attachmentBaseUrl;
  currentLang: string;
  isArabic: boolean;
  isAuthenticated: boolean = false;
  isSmallScreen = false;

  constructor(
    injector: Injector,
    private router: Router,
  ) {
    super(injector);
  }

  ngOnInit() {
    this.currentLang = abp.utils.getCookieValue('Abp.Localization.CultureName');
    this.isArabic = this.currentLang == 'ar' || this.currentLang == 'ar-EG';
    this.isAuthenticated = !!this.appSession?.user;
    this.checkScreenSize();
  }

  // HostListener removes the listener automatically (the old addEventListener leaked on every card)
  @HostListener('window:resize')
  checkScreenSize(): void {
    this.isSmallScreen = window.innerWidth <= 1023;
  }

  ngOnChanges(changes: SimpleChanges): void {
    this.isRecordOwner = this.account?.account?.partnerId == this.appSession?.user?.accountId;
  }

  get id(): number { return this.account.account.id; }
  get isManual(): boolean { return this.account.account.isManual; }

  deleteAccount() {
    this.deleteMe.emit();
  }

  edit(): void {
    if (!this.id) return;
    const editPrefix = this.isHost ? 'external' : 'manual';
    this.router.navigate([`/app/main/account/edit-${editPrefix}/${this.id}`]);
  }

  viewProfile(): void {
    if (!this.id) return;

    if (!this.fromMarketplace) {
      this.router.navigate([`/app/main/account/view/${this.id}`], {
        queryParams: { fromMarketplace: this.fromMarketplace }
      });
    } else {
      this.router.navigate([`/app/main/account/view-marketplace-acc/${this.id}`], {
        state: {
          accountType: this.account.account.accountType,
          ssin: this.account.account.ssin
        }
      });
    }
  }

  clickCardHandler() {
    this.isManual ? this.edit() : this.viewProfile();
  }

  getAccountTypeIcon(type: string): string {
    const accountType = (type || '').toLowerCase();

    if (accountType.includes('business')) return 'fas fa-building';
    if (accountType.includes('group')) return 'fas fa-users';
    if (accountType.includes('personal')) return 'fas fa-user';

    return 'fas fa-tag';
  }

  stopPropagation($event) {
    $event.stopPropagation();
  }
}
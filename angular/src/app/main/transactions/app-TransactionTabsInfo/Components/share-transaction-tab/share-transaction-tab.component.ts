import { Component, EventEmitter, Injector, Output, Input, SimpleChanges } from '@angular/core';
import { AppComponentBase } from '@shared/common/app-component-base';
import { AppConsts } from '@shared/AppConsts';
import { finalize } from 'rxjs/operators';
import { AppTransactionServiceProxy, AppPostsServiceProxy, SharingTransactionOptions, TransactionSharingDto, TenantTransactionInfo, GetAppTransactionsForViewDto, TransactionType } from '@shared/service-proxies/service-proxies';

interface AutoCompleteCompleteEvent {
  originalEvent: Event;
  query: string;
}
@Component({
  selector: 'app-share-transaction-tab',
  templateUrl: './share-transaction-tab.component.html',
  styleUrls: ['./share-transaction-tab.component.scss']
})
export class ShareTransactionTabComponent extends AppComponentBase {
  @Output() offShareTransactionEvent = new EventEmitter<any>();
  @Output() closeTranScreenEvent = new EventEmitter<any>();
  @Input("orderId") orderId: number;
  @Input("sharedWithUsers") sharedWithUsers: any;
  @Input("appTransactionsForViewDto") appTransactionsForViewDto: GetAppTransactionsForViewDto;

  @Output() onShareTransactionByMessage = new EventEmitter<{
    tenantTransactionInfo: TenantTransactionInfo[],
    appTransactionsForViewDto: GetAppTransactionsForViewDto
  }>();


  emailList: string;
  sharingList: any;
  sharingListForSave: any;
  searchContact: any[] | undefined;
  suggestionsContacts: any[] | undefined;
  contact: any[] | undefined;
  item: any;
  email: boolean | string
  saveText: boolean = false;
  validEmailFormate: boolean = true;
  sharedBefore: boolean = true;
  editMode: boolean = true;
  readyForSave: boolean = false;
  attachmentBaseUrl: string = AppConsts.attachmentBaseUrl;
  shareTranOptions: SharingTransactionOptions;
  messageBody: string;
  contactsToBeSharedWith: TransactionSharingDto[];
  dasableShareBtn: boolean = true;
  recipientResolutionError: string | undefined;

  constructor(
    injector: Injector,
    private _postService: AppPostsServiceProxy,
    private _AppTransactionServiceProxy: AppTransactionServiceProxy

  ) {
    super(injector);

  }
  ngOnChanges(changes: SimpleChanges) {
    this.checkSaveAvilabilty();
  }
  ngOnInit(): void {
    if (this.sharedWithUsers) {
      this.editMode = false;
      this.sharingListForSave = this.sharedWithUsers;
      this.sharingList = this.sharedWithUsers;
      for (let i = 0; i < this.sharingList.length; i++) {
        if (this.sharingList[i].userImage) {
          this.sharingList.filter(item => {
            if (item.id == this.sharingList[i].id) this.sharingList[i].isLoading = true;
          })
          this.getProfilePictureById(this.sharingList[i].userImage, this.sharingList[i], 'sharingList');
        }

      }
    }
    this.loadContactList();
  }
  checkSaveAvilabilty() {
    if (this.messageBody == '') this.messageBody = undefined
    if (!this.sharingListForSave && this.messageBody && !this.emailList || this.sharingListForSave && !this.messageBody && !this.emailList) this.dasableShareBtn = true;
    if (!this.emailList && this.messageBody && !this.sharingListForSave || this.emailList && !this.messageBody && !this.sharingListForSave || this.emailList && !this.messageBody && this.sharingListForSave) this.dasableShareBtn = true;
    if (this.sharingListForSave?.length == 0 && !this.editMode) this.dasableShareBtn = true;
    if (this.sharingListForSave && this.messageBody) this.dasableShareBtn = false;
    if (this.emailList && this.messageBody) this.dasableShareBtn = false;
    if (this.emailList && this.messageBody) this.readyForSave = true
    if (this.readyForSave && this.sharingListForSave?.length > 0) this.dasableShareBtn = false;
  }
  // shareTransaction() {
  //   let newsharingArray = [];
  //   let shareTranOptionsDto: any = {
  //     transactionId: undefined,
  //     message: '',
  //     transactionSharing: []
  //   };

  //   if (this.sharingListForSave && this.sharingListForSave?.length > 0) {
  //     this.sharingListForSave.forEach(function (contact, index) {
  //       let contactUser: any = {};
  //       contactUser.sharedTenantId = contact.tenantId;
  //       contactUser.sharedUserId = contact.userId;
  //       contactUser.sharedUserEMail = contact.email;
  //       contactUser.sharedUserName = contact.name;
  //       contactUser.sharedUserSureName = contact.name;
  //       contactUser.sharedUserTenantName = contact.tenantName;
  //       contactUser.id = contact.id;
  //       newsharingArray.push(contactUser);
  //     })
  //     shareTranOptionsDto['transactionId'] = this.orderId;
  //     shareTranOptionsDto['message'] = this.messageBody;
  //     shareTranOptionsDto['transactionSharing'] = newsharingArray;
  //     shareTranOptionsDto['subject'] = undefined;
  //     this.showMainSpinner();
  //     this._AppTransactionServiceProxy.shareTransactionByMessage(shareTranOptionsDto).subscribe(result => {
  //       if (result.result) {
  //         this.notify.success(this.l("TransactionHasBeenSent"));
  //         this.closeTransPopup();
  //         this.onShareTransactionByMessage.emit({
  //           tenantTransactionInfo: result.tenantTransactionInfos,
  //           appTransactionsForViewDto: this.appTransactionsForViewDto
  //         });
  //         this.hideMainSpinner();
  //       }
  //     })
  //   }
  //   if (this.emailList) {
  //     shareTranOptionsDto['transactionId'] = this.orderId;
  //     shareTranOptionsDto['message'] = this.messageBody;
  //     shareTranOptionsDto['emailAddresses'] = this.emailList.split(/[ ,]+/);
  //     this.showMainSpinner();
  //     this._AppTransactionServiceProxy.shareTransactionByEmail(shareTranOptionsDto).subscribe(result => {
  //       if (result) {
  //         this.notify.success(this.l("TransactionHasBeenSent"));
  //         this.closeTransPopup();
  //       }
  //       this.hideMainSpinner();
  //     })
  //   }

  // }

  shareTransaction() {
  const shareTranOptionsDto: any = {
    transactionId: this.orderId,
    message: this.messageBody,
    subject: undefined,
    transactionSharing: []
  };

  if (this.sharingListForSave?.length > 0) {
    const newsharingArray = this.sharingListForSave.map((contact) => {
   

      return {
        sharedTenantId: contact.tenantId,
        sharedUserId: contact.userId,
        sharedUserEMail: contact.email,
        sharedUserName: contact.userName,
        sharedUserSureName: contact.name,
        sharedUserTenantName: contact.tenantName,
        id: contact.id,

        // Send SSIN values if they exist on the selected contact object
        contactSSIN: contact.ssin ?? contact.contactSSIN ?? contact.contactSsin ?? null,
        companySSIN: contact.companySSIN ?? contact.companySsin ?? contact.tenantSSIN ?? contact.accountSSIN ?? null
      };
    });

    shareTranOptionsDto.transactionSharing = newsharingArray;

    this.showMainSpinner();

    this._AppTransactionServiceProxy
      .shareTransactionByMessage(shareTranOptionsDto)
      .pipe(finalize(() => this.hideMainSpinner()))
      .subscribe(result => {
        if (result?.result) {
          this.notify.success(this.l('TransactionHasBeenSent'));
          this.closeTransPopup();

          this.onShareTransactionByMessage.emit({
            tenantTransactionInfo: result.tenantTransactionInfos,
            appTransactionsForViewDto: this.appTransactionsForViewDto
          });
        }

      });
  }

  if (this.emailList) {
    const emailShareDto: any = {
      transactionId: this.orderId,
      message: this.messageBody,
      emailAddresses: this.emailList.split(/[ ,]+/)
    };

    this.showMainSpinner();

    this._AppTransactionServiceProxy
      .shareTransactionByEmail(emailShareDto)
      .subscribe(result => {
        if (result) {
          this.notify.success(this.l('TransactionHasBeenSent'));
          this.closeTransPopup();
        }

        this.hideMainSpinner();
      });
  }
}
  closeTransPopup() {
    this.closeTranScreenEvent.emit();
  }
  loadContactList() {
    this._AppTransactionServiceProxy.getTransactionContacts(this.orderId, '').subscribe(result => {
      for (let i = 0; i < result.length; i++) {
        if (result[i].userImage) {
          result.filter(item => {
            if (item.id == result[i].id) result[i].isLoading = true;
          })
          this.getProfilePictureById(result[i].userImage, result[i], 'sharingList');
        }

      }
      // Add the counterparty for this order type while preserving existing recipients.
      const transactionType = this.appTransactionsForViewDto?.transactionType;
      const role = transactionType === TransactionType.PurchaseOrder ? 'Seller' :
        transactionType === TransactionType.SalesOrder ? 'Buyer' : undefined;
      this.recipientResolutionError = role && !result.some(contact => contact['contactRole'] === role)
        ? `The ${role.toLowerCase()} user could not be resolved for this order.` : undefined;
      const existing = this.sharingList || [];
      const seen = new Set(existing.map(item => item.userId));
      const additions = result.filter(contact => {
        if (!role || contact['contactRole'] !== role || seen.has(contact.userId)) return false;
        seen.add(contact.userId);
        return true;
      });
      this.sharingList = [...existing, ...additions];
      this.sharingListForSave = this.sharingList.filter(contact => contact.removed !== true);
      if (additions.length > 0) this.editMode = true;
      this.checkSaveAvilabilty();
    })

  }
  validateSelectedContact() {
    const existing = this.sharingList || [];
    const selected = this.searchContact || [];
    this.searchContact = selected.filter((item, index) =>
      !existing.some(contact => contact.userId === item.userId) &&
      selected.findIndex(contact => contact.userId === item.userId) === index
    );
    return this.searchContact.length > 0;
  }
  selectContact(value) {
    this.editMode = true;
    this.checkSaveAvilabilty();

  }

  updateSelectedContacts() {
    let newsharingList;

    if (this.validateSelectedContact()) {
      newsharingList = this.sharingList;
      this.saveText = false;
      this.searchContact.forEach(function (item) {
        newsharingList.push(item);

      })
      this.sharingList = newsharingList;
      this.sharingListForSave = this.sharingList.filter(contact => {
        return contact.removed !== true;
      });
      this.searchContact = [];
      this.checkSaveAvilabilty();

    }

  }
  getProfilePictureById(id: string, contact: any, objectName: string) {
    let contactImage;
    const currentObject = this[objectName]
    this._postService
      .getProfilePictureAllByID(id)
      .subscribe((data) => {
        if (data.profilePicture) {
          contactImage = "data:image/jpeg;base64," + data.profilePicture;
          contact.userImage = contactImage;
          if (currentObject) {
            let indexInsideArray = currentObject.findIndex(a => a.id === contact.id);

            this[objectName].filter(item => {
              if (item.id == contact.id) currentObject[indexInsideArray].userImage = contactImage;
            })
            this[objectName] = currentObject;
          }


        }
      });
  }
  filterContacts(event: AutoCompleteCompleteEvent) {
    let filtered: any[] = [];
    let query = event.query;
    this._AppTransactionServiceProxy.getContactsList(query,this.appTransactionsForViewDto?.id).subscribe(result => {
      this.suggestionsContacts = [];
      for (let i = 0; i < result.length; i++) {
        if (result[i].userImage) {
          result.filter(item => {
            if (item.tenantId == result[i].tenantId) result[i].isLoading = true;
          })
          this.getProfilePictureById(result[i].userImage, result[i], 'suggestionsContacts');
        }

      }
      this.suggestionsContacts = result;
    })


  }
  removefromShareList(contact) {
    this.saveText = true;
    contact.removed = true;
    this.sharingListForSave = this.sharingList.filter(item => item.removed !== true);
    this.readyForSave = true;
    this.checkSaveAvilabilty();
  }
  reloadContact(contact) {
    contact.removed = false;
    this.sharingListForSave = this.sharingList.filter(item => item.removed !== true);
    this.checkSaveAvilabilty();
  }
  closeShareMode() {
    this.offShareTransactionEvent.emit();
  }
  validateEmailFormate() {
    let emailList = this.emailList.split(/[ ,]+/);
    var validRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/;
    let emailIsValid = true;
    emailList.forEach(function (email) {
      if (!email.match(validRegex)) {
        emailIsValid = false;

      }
    })
    this.validEmailFormate = emailIsValid;
  }

}
